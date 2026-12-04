#include "imu.h"
#include "config.h"
#include "LSM6DS3.h"
#include "Wire.h"

static LSM6DS3 imu(I2C_MODE, 0x6A);

// Accel STATUS register and its "new data" bit, so each sample is taken once and
// the chip's own clock sets the rate.
static const uint8_t STATUS_REG = 0x1E;
static const uint8_t XLDA_BIT   = 0x01;

static inline bool accelReady() {
  uint8_t s = 0;
  imu.readRegister(&s, STATUS_REG);
  return (s & XLDA_BIT) != 0;
}

bool imuBegin() {
  imu.settings.accelEnabled    = 1;
  imu.settings.accelRange      = ACCEL_RANGE_G;
  imu.settings.accelSampleRate = NOMINAL_RATE_HZ;
  imu.settings.accelBandWidth  = 400;
  imu.settings.gyroEnabled     = 0;
  imu.settings.tempEnabled     = 0;
  return imu.begin() == 0;
}

CaptureResult imuCapture(int16_t* buffer, uint32_t maxSamples, uint8_t seconds) {
  CaptureResult r = {0, 0.0f, false};
  uint32_t target = (uint32_t)seconds * 1000000UL;   // microseconds to run
  uint32_t tFirst = 0, tLast = 0;
  uint32_t start = micros();

  while (r.count < maxSamples && (micros() - start) < target) {
    if (!accelReady()) continue;
    int16_t x = imu.readRawAccelX();
    int16_t y = imu.readRawAccelY();
    int16_t z = imu.readRawAccelZ();
    uint32_t now = micros();
    if (r.count == 0) tFirst = now;
    tLast = now;

    int16_t* s = buffer + r.count * 3;
    s[0] = x; s[1] = y; s[2] = z;
    if (abs(x) >= 32760 || abs(y) >= 32760 || abs(z) >= 32760) r.clipped = true;
    r.count++;
  }

  // Measured rate from the processor clock: (samples - 1) / elapsed seconds.
  if (r.count > 1 && tLast > tFirst) r.rateHz = (float)(r.count - 1) * 1000000.0f / (float)(tLast - tFirst);
  else r.rateHz = NOMINAL_RATE_HZ;
  return r;
}

// Reads up to `maxN` samples into a small interleaved buffer over at most
// `budgetMs`. Returns the count. Shared by preview and baseline.
static uint32_t readBurst(int16_t* buf, uint32_t maxN, uint32_t budgetMs) {
  uint32_t n = 0;
  uint32_t start = millis();
  while (n < maxN && (millis() - start) < budgetMs) {
    if (!accelReady()) continue;
    int16_t* s = buf + n * 3;
    s[0] = imu.readRawAccelX();
    s[1] = imu.readRawAccelY();
    s[2] = imu.readRawAccelZ();
    n++;
  }
  return n;
}

PreviewResult imuPreview() {
  static int16_t buf[420 * 3];          // ~0.5 s at 833 Hz
  PreviewResult r = {0.0f, 0, false};
  uint32_t n = readBurst(buf, 420, 520);
  if (n < 8) return r;

  // Per-axis min, max and mean.
  long sum[3] = {0, 0, 0};
  int16_t lo[3] = {32767, 32767, 32767}, hi[3] = {-32768, -32768, -32768};
  for (uint32_t i = 0; i < n; i++)
    for (int a = 0; a < 3; a++) {
      int16_t v = buf[i * 3 + a];
      sum[a] += v;
      if (v < lo[a]) lo[a] = v;
      if (v > hi[a]) hi[a] = v;
    }

  // The liveliest axis is the one moving most (largest peak-to-peak).
  int axis = 0; int32_t best = -1;
  for (int a = 0; a < 3; a++) { int32_t pp = (int32_t)hi[a] - lo[a]; if (pp > best) { best = pp; axis = a; } }
  r.gForce = (best * 0.5f) * G_PER_COUNT;

  // Rough rpm from zero crossings of that axis about its mean.
  float mean = (float)sum[axis] / n;
  uint32_t crossings = 0;
  bool above = buf[axis] > mean;
  for (uint32_t i = 1; i < n; i++) {
    bool a2 = buf[i * 3 + axis] > mean;
    if (a2 != above) { crossings++; above = a2; }
  }
  float seconds = (float)n / NOMINAL_RATE_HZ;
  float hz = seconds > 0 ? (crossings / 2.0f) / seconds : 0.0f;
  r.rpm = (uint16_t)(hz * 60.0f + 0.5f);

  // Steady if the two halves of the window have similar amplitude.
  int16_t lo1 = 32767, hi1 = -32768, lo2 = 32767, hi2 = -32768;
  for (uint32_t i = 0; i < n; i++) {
    int16_t v = buf[i * 3 + axis];
    if (i < n / 2) { if (v < lo1) lo1 = v; if (v > hi1) hi1 = v; }
    else           { if (v < lo2) lo2 = v; if (v > hi2) hi2 = v; }
  }
  float pp1 = hi1 - lo1, pp2 = hi2 - lo2;
  r.steady = pp1 > 1 && pp2 > 1 && fabsf(pp1 - pp2) <= 0.2f * fmaxf(pp1, pp2);
  return r;
}

BaselineResult imuBaseline() {
  static int16_t buf[833 * 3];          // ~1 s
  BaselineResult r = {0, 0, 0, 0, false};
  uint32_t n = readBurst(buf, 833, 1100);
  if (n < 8) return r;

  long sum[3] = {0, 0, 0};
  int16_t lo[3] = {32767, 32767, 32767}, hi[3] = {-32768, -32768, -32768};
  for (uint32_t i = 0; i < n; i++)
    for (int a = 0; a < 3; a++) {
      int16_t v = buf[i * 3 + a];
      sum[a] += v;
      if (v < lo[a]) lo[a] = v;
      if (v > hi[a]) hi[a] = v;
    }
  r.x = (int16_t)(sum[0] / (long)n);
  r.y = (int16_t)(sum[1] / (long)n);
  r.z = (int16_t)(sum[2] / (long)n);
  uint16_t noise = 0;
  for (int a = 0; a < 3; a++) { uint16_t pp = (uint16_t)(hi[a] - lo[a]); if (pp > noise) noise = pp; }
  r.noise = noise;
  // 0.05 g is about 102 counts on the 16 g range.
  r.still = noise < 102;
  return r;
}
