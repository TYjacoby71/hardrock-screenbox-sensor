/*
 * Battery level and the status light.
 *
 * The battery read is board-specific and MUST BE CALIBRATED ON THE BENCH: the
 * divider ratio and ADC reference below are the published XIAO nRF52840 values,
 * but confirm the reported percent against a known charge before trusting it.
 * Charge detection is not wired: the XIAO's charger does not expose a clean
 * status pin by default, so `charging` stays false until hardware adds one.
 */
#pragma once
#include <Arduino.h>

// XIAO nRF52840: P0.14 enables the battery-sense divider, P0.31 reads it.
#ifndef PIN_VBAT_ENABLE
#define PIN_VBAT_ENABLE 14
#endif
#ifndef PIN_VBAT_READ
#define PIN_VBAT_READ 31
#endif

inline void powerBegin() {
  pinMode(PIN_VBAT_ENABLE, OUTPUT);
  digitalWrite(PIN_VBAT_ENABLE, LOW);     // LOW connects the divider
  analogReference(AR_INTERNAL_2_4);       // 2.4 V reference
  analogReadResolution(12);               // 0..4095

  pinMode(LED_RED, OUTPUT);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(LED_BLUE, OUTPUT);
}

// 0..100. Linear between 3.30 V (empty) and 4.20 V (full) — rough but enough to
// warn on low battery. CALIBRATE the divider constant on the bench.
inline uint8_t batteryPercent() {
  const float DIVIDER = 1510.0f / 510.0f;   // 1.0 MΩ + 0.51 MΩ to ground
  int raw = analogRead(PIN_VBAT_READ);
  float volts = ((float)raw / 4095.0f) * 2.4f * DIVIDER;
  float pct = (volts - 3.30f) / (4.20f - 3.30f) * 100.0f;
  if (pct < 0) pct = 0;
  if (pct > 100) pct = 100;
  return (uint8_t)(pct + 0.5f);
}

// The on-board RGB LED is active LOW (write LOW to light a colour).
inline void ledSet(bool r, bool g, bool b) {
  digitalWrite(LED_RED,   r ? LOW : HIGH);
  digitalWrite(LED_GREEN, g ? LOW : HIGH);
  digitalWrite(LED_BLUE,  b ? LOW : HIGH);
}
