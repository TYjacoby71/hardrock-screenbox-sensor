/*
 * Build-time settings for one sensor. The only thing that changes per unit is
 * SENSOR_NUMBER, which sets the Bluetooth name (1 -> "SB-01").
 */
#pragma once
#include <Arduino.h>

// --- identity ---
#define SENSOR_NUMBER   1            // 1 gives the name SB-01. Change per unit.
// Firmware version reported in INFO. 0.0.0 is this first complete cut, written
// against the protocol and the app's demo sensor but not yet run on a board.
#define FW_MAJOR        0
#define FW_MINOR        0
#define FW_PATCH        0

// --- measurement ---
#define ACCEL_RANGE_G   16           // full scale, g
#define NOMINAL_RATE_HZ 833          // the measured rate is reported separately
#define G_PER_COUNT     (16.0f / 32768.0f)

// Longest capture we keep in memory. 10 s is the design point; RAM limits the
// most we can hold alongside the Bluetooth stack. Requests above this are
// clamped. ~10000 samples * 3 axes * 2 bytes = ~60 KB. Confirm no out-of-memory
// on the bench before raising it.
#define MAX_SAMPLES     10000

// --- timing ---
#define IDLE_SLEEP_MS   (5UL * 60UL * 1000UL)   // sleep after this long idle
#define STATE_HEARTBEAT_MS  60000UL             // send STATE at least this often
#define PREVIEW_PERIOD_MS   500UL               // twice a second

// Deep sleep after IDLE_SLEEP_MS with no connection, per the build list. Waking
// is by the power switch (off then on), which is the only control the hand-built
// unit has. Sleep is skipped while on USB so bench work is not interrupted. Set
// to 0 to keep the sensor always advertising.
#define ENABLE_DEEP_SLEEP   1

// --- status light (XIAO nRF52840 on-board RGB LED; the pins are active LOW) ---
// LED_RED, LED_GREEN, LED_BLUE are defined by the board package's variant.
