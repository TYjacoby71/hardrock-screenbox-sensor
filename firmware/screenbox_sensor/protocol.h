/*
 * The exact bytes the sensor sends and receives. This is the firmware twin of
 * app/src/sensor/protocol.ts and docs/ble-protocol.md. If you change one, change
 * all three. All multi-byte numbers are little-endian (the nRF52840's own order).
 */
#pragma once
#include <Arduino.h>
#include "config.h"

#define PROTOCOL_VERSION 1

// 128-bit UUIDs. Bluefruit wants the 16 bytes in reverse (little-endian) order,
// so these are the string UUIDs from the protocol doc written back to front.
//   service 7b1e0001-..., command ...0002, status ...0003, data ...0004
static const uint8_t UUID_SERVICE[16] = {0x10,0x4f,0x2e,0x3d,0x6b,0x9c,0xf2,0xa1,0x8a,0x4e,0x3c,0x5d,0x01,0x00,0x1e,0x7b};
static const uint8_t UUID_COMMAND[16] = {0x10,0x4f,0x2e,0x3d,0x6b,0x9c,0xf2,0xa1,0x8a,0x4e,0x3c,0x5d,0x02,0x00,0x1e,0x7b};
static const uint8_t UUID_STATUS[16]  = {0x10,0x4f,0x2e,0x3d,0x6b,0x9c,0xf2,0xa1,0x8a,0x4e,0x3c,0x5d,0x03,0x00,0x1e,0x7b};
static const uint8_t UUID_DATA[16]    = {0x10,0x4f,0x2e,0x3d,0x6b,0x9c,0xf2,0xa1,0x8a,0x4e,0x3c,0x5d,0x04,0x00,0x1e,0x7b};

// Commands (app writes to the Command characteristic). Byte 0 is the code.
enum Command : uint8_t {
  CMD_ZERO     = 0x01,
  CMD_CAPTURE  = 0x02,
  CMD_SEND     = 0x03,
  CMD_CANCEL   = 0x04,
  CMD_PREVIEW  = 0x05,
  CMD_GET_INFO = 0x06,
};

// Status message types (sensor notifies on the Status characteristic).
enum Status : uint8_t {
  ST_INFO          = 0x10,
  ST_STATE         = 0x11,
  ST_PREVIEW       = 0x12,
  ST_BASELINE      = 0x13,
  ST_CAPTURE_READY = 0x14,
  ST_TRANSFER_DONE = 0x15,
  ST_ERROR         = 0x1f,
};

enum SensorState : uint8_t {
  STATE_IDLE = 0, STATE_ZEROING = 1, STATE_CAPTURING = 2, STATE_READY = 3, STATE_SENDING = 4,
};

enum ErrorCode : uint8_t {
  ERR_BUSY = 1, ERR_NO_CAPTURE = 2, ERR_BAD_ARGUMENT = 3, ERR_SENSOR_FAULT = 4, ERR_MOVED_DURING_ZERO = 5,
};

#define BYTES_PER_SAMPLE 6   // x, y, z as three signed 16-bit counts

// --- little-endian writers ---
inline void put_u16(uint8_t* b, uint16_t v) { b[0] = v & 0xff; b[1] = (v >> 8) & 0xff; }
inline void put_u32(uint8_t* b, uint32_t v) { b[0]=v&0xff; b[1]=(v>>8)&0xff; b[2]=(v>>16)&0xff; b[3]=(v>>24)&0xff; }
inline void put_i16(uint8_t* b, int16_t v) { put_u16(b, (uint16_t)v); }

// --- message builders. Each fills `out` and returns the length. ---

inline uint8_t build_info(uint8_t* out, uint16_t sensorNumber, uint8_t battery) {
  out[0] = ST_INFO;
  out[1] = PROTOCOL_VERSION;
  put_u16(out + 2, sensorNumber);
  out[4] = FW_MAJOR; out[5] = FW_MINOR; out[6] = FW_PATCH;
  out[7] = ACCEL_RANGE_G;
  put_u16(out + 8, NOMINAL_RATE_HZ);
  out[10] = battery;
  return 11;
}

inline uint8_t build_state(uint8_t* out, uint8_t state, uint8_t battery, bool charging, bool lowBattery) {
  out[0] = ST_STATE; out[1] = state; out[2] = battery;
  out[3] = (charging ? 1 : 0) | (lowBattery ? 2 : 0);
  return 4;
}

inline uint8_t build_preview(uint8_t* out, float gForce, uint16_t rpm, bool steady) {
  out[0] = ST_PREVIEW;
  uint32_t g100 = (uint32_t)(gForce * 100.0f + 0.5f);
  put_u16(out + 1, g100 > 65535 ? 65535 : (uint16_t)g100);
  put_u16(out + 3, rpm);
  out[5] = steady ? 1 : 0;
  return 6;
}

inline uint8_t build_baseline(uint8_t* out, int16_t x, int16_t y, int16_t z, uint16_t noise, bool still) {
  out[0] = ST_BASELINE;
  put_i16(out + 1, x); put_i16(out + 3, y); put_i16(out + 5, z);
  put_u16(out + 7, noise);
  out[9] = still ? 1 : 0;
  return 10;
}

inline uint8_t build_capture_ready(uint8_t* out, uint32_t sampleCount, float rateHz, bool clipped,
                                   uint32_t crc, uint16_t packetCount, uint8_t samplesPerPacket) {
  out[0] = ST_CAPTURE_READY;
  put_u32(out + 1, sampleCount);
  put_u32(out + 5, (uint32_t)(rateHz * 1000.0f + 0.5f));   // thousandths of a hertz
  out[9] = clipped ? 1 : 0;
  put_u32(out + 10, crc);
  put_u16(out + 14, packetCount);
  out[16] = samplesPerPacket;
  return 17;
}

inline uint8_t build_transfer_done(uint8_t* out, uint16_t packetsSent) {
  out[0] = ST_TRANSFER_DONE; put_u16(out + 1, packetsSent); return 3;
}

inline uint8_t build_error(uint8_t* out, uint8_t opcode, uint8_t code) {
  out[0] = ST_ERROR; out[1] = opcode; out[2] = code; return 3;
}
