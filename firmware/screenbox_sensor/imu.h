/*
 * The motion chip: set-up, the 10-second capture, and the quick estimates the
 * placement preview and (optional) baseline need. Raw counts only — no filtering
 * and no gravity removal, exactly as the app expects. The app does all the math.
 */
#pragma once
#include <Arduino.h>

struct CaptureResult {
  uint32_t count;        // samples actually taken
  float    rateHz;       // measured from the processor clock, not assumed 833
  bool     clipped;      // a reading hit the 16 g ceiling
};

struct PreviewResult {
  float    gForce;       // half peak-to-peak of the liveliest axis, in g
  uint16_t rpm;          // from that axis's zero crossings
  bool     steady;       // the last readings agree, i.e. the sensor is seated
};

struct BaselineResult {
  int16_t  x, y, z;      // average counts while held still
  uint16_t noise;        // largest peak-to-peak on any axis, counts
  bool     still;        // noise under ~0.05 g
};

// Returns false if the chip is not found.
bool imuBegin();

// Fills `buffer` (interleaved x,y,z counts) with up to maxSamples, sampling for
// about `seconds`. The chip sets the pace; we accept each new sample once.
CaptureResult imuCapture(int16_t* buffer, uint32_t maxSamples, uint8_t seconds);

PreviewResult  imuPreview();
BaselineResult imuBaseline();
