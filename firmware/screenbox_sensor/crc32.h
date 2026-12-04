/*
 * CRC-32, the common IEEE/zip/Ethernet one (polynomial 0xEDB88320). Must match
 * app/src/sensor/protocol.ts crc32() exactly, byte for byte, or the app will
 * reject every capture. Computed on the fly so no 1 KB table sits in RAM.
 */
#pragma once
#include <Arduino.h>

inline uint32_t crc32_all(const uint8_t* data, size_t len) {
  uint32_t crc = 0xFFFFFFFFUL;
  for (size_t i = 0; i < len; i++) {
    crc ^= data[i];
    for (int k = 0; k < 8; k++) crc = (crc & 1) ? (0xEDB88320UL ^ (crc >> 1)) : (crc >> 1);
  }
  return crc ^ 0xFFFFFFFFUL;
}
