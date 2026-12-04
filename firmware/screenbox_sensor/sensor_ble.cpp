#include "sensor_ble.h"
#include "protocol.h"
#include <bluefruit.h>

static BLEService        svc(UUID_SERVICE);
static BLECharacteristic chCommand(UUID_COMMAND);
static BLECharacteristic chStatus(UUID_STATUS);
static BLECharacteristic chData(UUID_DATA);

// The write callback runs in the Bluetooth stack's context, so it only copies
// the command into this small mailbox; the main loop picks it up.
static volatile uint16_t pendingLen = 0;
static uint8_t           pendingBuf[32];

static void onWrite(uint16_t, BLECharacteristic*, uint8_t* data, uint16_t len) {
  if (len == 0 || len > sizeof(pendingBuf)) return;
  memcpy(pendingBuf, data, len);
  pendingLen = len;
}

static void onConnect(uint16_t handle) {
  BLEConnection* c = Bluefruit.Connection(handle);
  if (c) c->requestPHY();          // allow 2M PHY for faster transfer where supported
}
static void onDisconnect(uint16_t, uint8_t) { pendingLen = 0; }

void bleBegin(const char* name) {
  // Ask for the biggest MTU and event length so Data packets can hold 40 samples.
  Bluefruit.configPrphBandwidth(BANDWIDTH_MAX);
  Bluefruit.begin(1, 0);           // one peripheral connection, no central
  Bluefruit.setTxPower(4);
  Bluefruit.setName(name);
  Bluefruit.Periph.setConnectCallback(onConnect);
  Bluefruit.Periph.setDisconnectCallback(onDisconnect);

  svc.begin();

  chCommand.setProperties(CHR_PROPS_WRITE);
  chCommand.setPermission(SECMODE_OPEN, SECMODE_OPEN);
  chCommand.setMaxLen(sizeof(pendingBuf));
  chCommand.setWriteCallback(onWrite);
  chCommand.begin();

  chStatus.setProperties(CHR_PROPS_NOTIFY);
  chStatus.setPermission(SECMODE_OPEN, SECMODE_NO_ACCESS);
  chStatus.setMaxLen(20);          // longest status message is 17 bytes
  chStatus.begin();

  chData.setProperties(CHR_PROPS_NOTIFY);
  chData.setPermission(SECMODE_OPEN, SECMODE_NO_ACCESS);
  chData.setMaxLen(244);           // 2-byte packet number + up to 40 samples
  chData.begin();

  Bluefruit.Advertising.addFlags(BLE_GAP_ADV_FLAGS_LE_ONLY_GENERAL_DISC_MODE);
  Bluefruit.Advertising.addTxPower();
  Bluefruit.Advertising.addService(svc);
  Bluefruit.Advertising.addName();
  Bluefruit.Advertising.restartOnDisconnect(true);
  Bluefruit.Advertising.setInterval(32, 244);   // units of 0.625 ms
  Bluefruit.Advertising.setFastTimeout(30);
  Bluefruit.Advertising.start(0);               // 0 = advertise forever
}

bool bleConnected() { return Bluefruit.connected() > 0; }

uint16_t bleMaxPayload() {
  BLEConnection* c = Bluefruit.Connection(0);
  uint16_t mtu = c ? c->getMtu() : 23;
  return mtu > 3 ? mtu - 3 : 20;
}

bool bleNotifyStatus(const uint8_t* data, uint16_t len) {
  if (!chStatus.notifyEnabled()) return false;
  return chStatus.notify(data, len);
}

bool bleNotifyData(const uint8_t* data, uint16_t len) {
  if (!chData.notifyEnabled()) return false;
  return chData.notify(data, len);
}

uint16_t blePollCommand(uint8_t* out, uint16_t maxLen) {
  if (pendingLen == 0) return 0;
  noInterrupts();
  uint16_t len = pendingLen;
  if (len > maxLen) len = maxLen;
  memcpy(out, pendingBuf, len);
  pendingLen = 0;
  interrupts();
  return len;
}
