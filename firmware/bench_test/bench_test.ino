/*
 * Bench test — build order step 1.
 *
 * Board: Seeed XIAO nRF52840 Sense (the "Sense" model, which has the 6-axis
 * motion chip on board). Framework: Arduino, with Seeed's nRF52 board package.
 *
 * What it does: sets the motion chip to the same mode the real firmware uses
 * (three axes, 16 g range, 833 samples per second) and prints readings over
 * USB serial. Use it to confirm, before any Bluetooth exists, that:
 *   1. the chip is found and talks,
 *   2. it reads about 1.00 g on each axis in turn when the board is held still,
 *   3. the samples really arrive at roughly 833 per second.
 *
 * How to use:
 *   - Flash it (see firmware/README.md).
 *   - Open the Arduino Serial Monitor at 115200 baud.
 *   - Lay the board flat, then on each edge, then on each end. The axis facing
 *     straight up or down should read close to +1.00 or -1.00 g, the other two
 *     close to 0. The total should stay near 1.00 g whichever way it sits.
 *
 * This sketch only prints. It stores nothing and uses no Bluetooth.
 */

#include "LSM6DS3.h"
#include "Wire.h"

// The motion chip on the XIAO nRF52840 Sense sits on the I2C bus at address 0x6A.
LSM6DS3 imu(I2C_MODE, 0x6A);

// Raw counts to g on the 16 g range: the reading spans -32768..32767 for -16..16 g.
static const float G_PER_COUNT = 16.0f / 32768.0f;

// Accelerometer STATUS register and its "new data ready" bit, so we take each
// sample the chip produces exactly once and let the chip set the pace.
static const uint8_t STATUS_REG = 0x1E;
static const uint8_t XLDA_BIT   = 0x01;

static bool accelReady() {
  uint8_t s = 0;
  imu.readRegister(&s, STATUS_REG);
  return (s & XLDA_BIT) != 0;
}

void setup() {
  Serial.begin(115200);
  while (!Serial) delay(10);   // wait for the USB serial monitor

  // Match the real firmware's capture settings.
  imu.settings.accelEnabled    = 1;
  imu.settings.accelRange      = 16;    // g
  imu.settings.accelSampleRate = 833;   // Hz
  imu.settings.accelBandWidth  = 400;   // Hz anti-alias filter
  imu.settings.gyroEnabled     = 0;     // not used; saves power
  imu.settings.tempEnabled     = 0;

  if (imu.begin() != 0) {
    Serial.println("MOTION CHIP NOT FOUND. Check it is the 'Sense' board.");
    while (true) delay(1000);
  }
  Serial.println("Motion chip OK. Reading at 833 Hz, 16 g range.");
  Serial.println("Hold the board still each way up; one axis should read ~1.00 g.");
  Serial.println();
}

void loop() {
  // Count real samples over one second to show the achieved rate, and print the
  // latest reading in g so you can watch the axes.
  uint32_t start = micros();
  uint32_t count = 0;
  int16_t x = 0, y = 0, z = 0;

  while ((micros() - start) < 1000000UL) {
    if (accelReady()) {
      x = imu.readRawAccelX();
      y = imu.readRawAccelY();
      z = imu.readRawAccelZ();
      count++;
    }
  }

  float gx = x * G_PER_COUNT, gy = y * G_PER_COUNT, gz = z * G_PER_COUNT;
  float total = sqrtf(gx * gx + gy * gy + gz * gz);

  Serial.print("rate ~ ");  Serial.print(count);          Serial.print(" Hz   ");
  Serial.print("X ");  Serial.print(gx, 2);  Serial.print(" g  ");
  Serial.print("Y ");  Serial.print(gy, 2);  Serial.print(" g  ");
  Serial.print("Z ");  Serial.print(gz, 2);  Serial.print(" g   ");
  Serial.print("total "); Serial.print(total, 2); Serial.println(" g");
}
