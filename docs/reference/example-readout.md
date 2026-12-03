# Reference readout from the existing sensor

Values transcribed from one report produced by the commercial sensor the team uses today (test dated 2026-11-24). The original PDF is not stored here. Use these numbers as a target for what our report must cover and as a sanity check for the math.

Machine as recorded: linear movement, forward stroke, one deck in use.

## Overview

| Location | G-force (g) | Lateral (g) | Stroke (mm) | RPM |
| --- | --- | --- | --- | --- |
| Left Feed | 1.6 | 0.2 | 3.4 | 891 |
| Right Feed | 1.7 | 0.3 | 3.6 | 891 |
| Left Discharge | 1.7 | 0.2 | 3.8 | 891 |
| Right Discharge | 1.7 | 0.3 | 3.7 | 891 |

## Per-location detail

| Measure | Left Feed | Right Feed | Left Discharge | Right Discharge |
| --- | --- | --- | --- | --- |
| Sample frequency (Hz) | 780.2 | 780.2 | 779.6 | 780.2 |
| Vibrating frequency (Hz) | 14.9 | 14.9 | 14.8 | 14.9 |
| Angle (deg) | -46.1 | -45.6 | -53.5 | -56 |
| Acceleration x-y (g) | 1.6 | 1.7 | 1.7 | 1.7 |
| Stroke x-y (mm) | 3.4 | 3.6 | 3.8 | 3.7 |
| Acceleration horizontal x (g, min / max) | -1.1 / 1.1 | -1.4 / 1.2 | -1.1 / 1.0 | -1.0 / 1.0 |
| Acceleration vertical y (g, min / max) | -1.2 / 1.2 | -1.2 / 1.2 | -1.4 / 1.4 | -1.4 / 1.4 |
| Acceleration lateral z (g, min / max) | -0.2 / 0.2 | -0.3 / 0.3 | -0.2 / 0.2 | -0.2 / 0.3 |
| Stroke horizontal x (mm) | 2.5 | 2.9 | 2.4 | 2.2 |
| Stroke vertical y (mm) | 2.7 | 2.6 | 3.1 | 3.2 |
| Stroke lateral z (mm) | 0.5 | 0 | 0.5 | 0.6 |

## Charts on each location page

- Orbit plot: x against y displacement in mm, on a grid from -5 to 5.
- Frequency spectrum, 0 to 200 Hz, one clear peak near 15 Hz.
- Displacement over time for x, y and z, about 375 data points.

## Observations

- Left-side and right-side orbits appear mirrored, consistent with the sensor facing opposite ways on each side plate.
- The Right Feed orbit is a widened, rough cloud and its x trace is noisy.
- Overview diagram shows feed at the bottom, discharge at the top and flow upward, with left and right named facing downstream.
