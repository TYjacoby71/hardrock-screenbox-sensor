# Firmware

Sensor-side code for the Seeed XIAO nRF52840 Sense. **Not written yet.**

What the firmware must do is specified in two places:

- [docs/ble-protocol.md](../docs/ble-protocol.md): the Bluetooth service, every command and reply byte by byte, and the capture transfer.
- [docs/build-list.md](../docs/build-list.md), "Firmware build": sampling, status light, power.

The app contains a working model of the sensor, `app/src/sensor/demoSensor.ts`. It answers every command exactly as the firmware should, so it can be read side by side with the protocol document while writing the real thing. `app/src/sensor/protocol.ts` has the byte layouts as code, with tests.

First step (build order step 2): board on USB, stream three-axis samples at 833 Hz over serial, confirm 1 g at rest on each axis.
