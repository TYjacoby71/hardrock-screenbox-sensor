/*
 * Screen Box Sensor firmware — build order step 2.
 *
 * Board: Seeed XIAO nRF52840 Sense, Arduino framework, Adafruit Bluefruit stack
 * (bundled with Seeed's nRF52 board package).
 *
 * The sensor stays dumb on purpose: it records raw three-axis motion and hands
 * it to the phone, which does all the analysis. Improving the math later needs
 * only an app update, not a reflash.
 *
 * The exact Bluetooth bytes are in protocol.h / docs/ble-protocol.md, and
 * app/src/sensor/demoSensor.ts is a working model of this behaviour — read the
 * two side by side. Do step 1 (bench_test) first to prove the motion chip.
 *
 * Verify on the bench (this cannot be tested without the board):
 *   - the app finds "SB-01", connects, and shows live preview;
 *   - a reading transfers and the report looks right;
 *   - battery percent is sane (calibrate the divider in power.h).
 */

#include "config.h"
#include "protocol.h"
#include "crc32.h"
#include "imu.h"
#include "sensor_ble.h"
#include "power.h"

// Where a capture lives until the next one. Interleaved x,y,z counts; because the
// nRF52840 is little-endian, the raw bytes of this buffer are already the wire
// order the app expects, so we CRC and send them straight.
static int16_t  captureBuf[MAX_SAMPLES * 3];
static uint32_t captureCount = 0;
static float    captureRate  = 0.0f;
static bool     captureClipped = false;
static uint32_t captureCrc   = 0;
static uint8_t  perPacket    = 40;
static uint16_t packetCount  = 0;

static uint8_t  state = STATE_IDLE;
static bool     previewOn = false;
static uint32_t lastPreview = 0;
static uint32_t lastState = 0;
static uint32_t lastActivity = 0;

static uint8_t outbuf[20];     // status messages (max 17 bytes)

// ---- small helpers ----

// True when USB power is present (the VBUS-detect bit in the power peripheral).
// Used to avoid sleeping during bench work on a cable.
static bool usbConnected() {
  return (NRF_POWER->USBREGSTATUS & POWER_USBREGSTATUS_VBUSDETECT_Msk) != 0;
}

static void sendState() {
  uint8_t b = batteryPercent();
  bool low = b < 15;
  uint8_t n = build_state(outbuf, state, b, false /* charging not wired */, low);
  bleNotifyStatus(outbuf, n);
  lastState = millis();
}

static void sendError(uint8_t op, uint8_t code) {
  uint8_t n = build_error(outbuf, op, code);
  bleNotifyStatus(outbuf, n);
}

static void setState(uint8_t s) { state = s; sendState(); }

static void ledForState() {
  switch (state) {
    case STATE_CAPTURING: ledSet(false, true, false); break;    // green
    case STATE_SENDING:   ledSet(false, true, false); break;    // green
    default:
      if (batteryPercent() < 15) ledSet(true, false, false);    // red low battery
      else ledSet(false, false, true);                          // blue connected/ready
  }
}

// ---- commands ----

static void doGetInfo() {
  uint8_t n = build_info(outbuf, SENSOR_NUMBER, batteryPercent());
  bleNotifyStatus(outbuf, n);
  sendState();
}

static void doZero() {
  // Optional bench self-check. The app no longer sends this; a good sensor at
  // rest reads about 1 g total.
  if (state == STATE_CAPTURING || state == STATE_SENDING) { sendError(CMD_ZERO, ERR_BUSY); return; }
  setState(STATE_ZEROING);
  BaselineResult b = imuBaseline();
  state = STATE_IDLE;
  uint8_t n = build_baseline(outbuf, b.x, b.y, b.z, b.noise, b.still);
  bleNotifyStatus(outbuf, n);
  sendState();
}

static void doCapture(uint8_t seconds) {
  if (state == STATE_CAPTURING || state == STATE_SENDING) { sendError(CMD_CAPTURE, ERR_BUSY); return; }
  if (seconds < 1) seconds = 10;
  if (seconds > 30) seconds = 30;
  setState(STATE_CAPTURING);
  ledForState();

  CaptureResult r = imuCapture(captureBuf, MAX_SAMPLES, seconds);
  if (r.count == 0) {                 // chip stopped responding mid-capture
    state = STATE_IDLE;
    sendError(CMD_CAPTURE, ERR_SENSOR_FAULT);
    sendState();
    return;
  }

  captureCount   = r.count;
  captureRate    = r.rateHz;
  captureClipped = r.clipped;
  captureCrc     = crc32_all((const uint8_t*)captureBuf, captureCount * BYTES_PER_SAMPLE);

  // Fit as many samples as the negotiated MTU allows, up to 40 (a Data packet is
  // a 2-byte number plus 6 bytes per sample).
  uint16_t payload = bleMaxPayload();
  int fit = ((int)payload - 2) / BYTES_PER_SAMPLE;
  if (fit < 1) fit = 1;
  if (fit > 40) fit = 40;
  perPacket   = (uint8_t)fit;
  packetCount = (uint16_t)((captureCount + perPacket - 1) / perPacket);

  state = STATE_READY;
  uint8_t n = build_capture_ready(outbuf, captureCount, captureRate, captureClipped,
                                  captureCrc, packetCount, perPacket);
  bleNotifyStatus(outbuf, n);
  sendState();
}

static void doSend(uint16_t fromPacket) {
  if (captureCount == 0) { sendError(CMD_SEND, ERR_NO_CAPTURE); return; }
  setState(STATE_SENDING);
  ledForState();

  uint8_t packet[244];
  uint16_t sent = 0;
  const uint32_t chunkSamples = perPacket;
  const uint32_t chunkBytes = chunkSamples * BYTES_PER_SAMPLE;

  for (uint16_t p = fromPacket; p < packetCount; p++) {
    // Let a CANCEL (or disconnect) stop a long transfer between packets.
    uint8_t cmd[32];
    if (blePollCommand(cmd, sizeof(cmd)) && cmd[0] == CMD_CANCEL) {
      setState(STATE_READY);
      return;
    }
    if (!bleConnected()) { state = STATE_READY; return; }

    uint32_t byteOffset = (uint32_t)p * chunkBytes;
    uint32_t remaining = captureCount * BYTES_PER_SAMPLE - byteOffset;
    uint16_t len = (uint16_t)min((uint32_t)chunkBytes, remaining);

    put_u16(packet, p);
    memcpy(packet + 2, (const uint8_t*)captureBuf + byteOffset, len);

    // Notify, retrying while the Bluetooth buffer is momentarily full.
    int tries = 0;
    while (!bleNotifyData(packet, len + 2)) {
      if (++tries > 50 || !bleConnected()) break;
      delay(2);
    }
    sent++;
    if ((p & 7) == 7) delay(1);       // pace the radio a little every 8 packets
  }

  state = STATE_READY;
  uint8_t n = build_transfer_done(outbuf, sent);
  bleNotifyStatus(outbuf, n);
  sendState();
}

static void handleCommand(const uint8_t* cmd, uint16_t len) {
  lastActivity = millis();
  switch (cmd[0]) {
    case CMD_GET_INFO: doGetInfo(); break;
    case CMD_PREVIEW:  previewOn = (len >= 2 && cmd[1] != 0); break;
    case CMD_ZERO:     doZero(); break;
    case CMD_CAPTURE:  doCapture(len >= 2 ? cmd[1] : 10); break;
    case CMD_SEND:     doSend(len >= 3 ? (uint16_t)(cmd[1] | (cmd[2] << 8)) : 0); break;
    case CMD_CANCEL:   setState(STATE_IDLE); break;
    default:           sendError(cmd[0], ERR_BAD_ARGUMENT); break;
  }
}

// ---- Arduino entry points ----

void setup() {
  powerBegin();
  ledSet(false, false, true);        // blue: starting / ready to pair

  if (!imuBegin()) {
    // Motion chip missing: blink red forever so the fault is obvious.
    while (true) { ledSet(true, false, false); delay(300); ledSet(false, false, false); delay(300); }
  }

  char name[8];
  snprintf(name, sizeof(name), "SB-%02d", SENSOR_NUMBER);
  bleBegin(name);

  lastActivity = millis();
}

void loop() {
  // 1. Any command from the app.
  uint8_t cmd[32];
  uint16_t len = blePollCommand(cmd, sizeof(cmd));
  if (len > 0) handleCommand(cmd, len);

  // 2. Live preview while asked and not mid-capture.
  if (previewOn && bleConnected() && (state == STATE_IDLE || state == STATE_READY)
      && millis() - lastPreview >= PREVIEW_PERIOD_MS) {
    PreviewResult p = imuPreview();
    uint8_t n = build_preview(outbuf, p.gForce, p.rpm, p.steady);
    bleNotifyStatus(outbuf, n);
    lastPreview = millis();
    lastActivity = millis();
  }

  // 3. Heartbeat so the app always has a fresh battery/state reading.
  if (bleConnected() && millis() - lastState >= STATE_HEARTBEAT_MS) sendState();

  // 4. Status light.
  ledForState();

  // 5. Idle handling: sleep after a spell with no connection, to save the
  //    battery. The user wakes it by switching off and on. Skipped while on USB
  //    so flashing and bench work are not cut short. See ENABLE_DEEP_SLEEP.
#if defined(ENABLE_DEEP_SLEEP) && ENABLE_DEEP_SLEEP
  if (!bleConnected() && !usbConnected() && millis() - lastActivity > IDLE_SLEEP_MS) {
    ledSet(false, false, false);
    // SoftDevice is running, so power down through it. The chip restarts from
    // reset when the switch is cycled; there is no other wake source wired.
    sd_power_system_off();
  }
#endif

  delay(2);
}
