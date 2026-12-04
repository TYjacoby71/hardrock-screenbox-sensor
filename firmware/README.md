# Firmware

Sensor-side code for the **Seeed XIAO nRF52840 Sense** (the "Sense" model — it
has the 6-axis motion chip on board). Written in the Arduino framework.

Two sketches:

| Folder | What it is |
| --- | --- |
| `bench_test/` | **Build step 1.** Streams the three axes over USB serial so you can confirm the motion chip works and reads ~1 g at rest. No Bluetooth. |
| `screenbox_sensor/` | **Build step 2.** The real firmware: the Bluetooth service, the 10-second capture, live preview, status light and battery. |

The design behind these is in [../docs/build-list.md](../docs/build-list.md)
("Firmware build") and the exact Bluetooth bytes in
[../docs/ble-protocol.md](../docs/ble-protocol.md). The app contains a working
model of this firmware at `app/src/sensor/demoSensor.ts`, with the byte layouts
as code (and tests) in `app/src/sensor/protocol.ts`. Read them side by side.

> **Status: version 0.0 — complete, not yet run on hardware.** Everything the
> protocol calls for is implemented. The message format has been checked
> byte-for-byte against the app (see "What has been verified"), but nothing here
> has been compiled for the board or flashed. The hardware-specific parts are
> flagged in the code with what to confirm the first time you have a unit.

## One-time setup of the tools

1. Install the **Arduino IDE** (2.x).
2. Add Seeed's board package: File > Preferences > *Additional boards manager
   URLs*, add
   `https://files.seeedstudio.com/arduino/package_seeeduino_boards_index.json`,
   then Tools > Board > Boards Manager, search **Seeed nRF52**, install
   *Seeed nRF52 Boards*. (This package bundles the **Adafruit Bluefruit**
   Bluetooth stack the firmware uses — no separate install.)
3. Install the IMU library: Tools > Manage Libraries, search
   **Seeed Arduino LSM6DS3**, install it.
4. Select the board: Tools > Board > Seeed nRF52 Boards >
   **Seeed XIAO nRF52840 Sense**.

## Step 1 — prove the motion chip

1. Open `bench_test/bench_test.ino`.
2. Plug the board in over USB-C, select its port, click Upload.
3. Open Serial Monitor at **115200** baud.
4. It prints the achieved sample rate (~833 Hz) and the X/Y/Z reading in g.
   Lay the board flat, on each edge and each end: the axis pointing up or down
   should read close to ±1.00 g, the others near 0, and the total near 1.00 g
   whichever way it sits.

If it says the chip was not found, you likely have the non-Sense XIAO nRF52840.

## Step 2 — the real firmware

1. Open `screenbox_sensor/screenbox_sensor.ino` (the other files in that folder
   compile with it automatically).
2. Set the unit's number in `config.h`: `SENSOR_NUMBER 1` makes it advertise as
   `SB-01`. Give each sensor you build a different number.
3. Upload. The on-board LED shows status: **blue** ready/connected,
   **green** capturing or sending, **red** low battery, **blinking red** the
   motion chip was not found.
4. In a development build of the app, connect to `SB-01`, watch live preview,
   take a reading, and check the report.

Firmware updates after the first flash can also be done without the IDE: the
board shows up as a USB drive when you double-tap reset; drag the compiled
`.uf2` onto it.

## Wiring (hand-built unit)

Almost everything is on the board. Beyond it:

- **Battery:** a 3.7 V LiPo to the board's battery pads (B+ / B-). The board's
  own charger handles charging over USB-C.
- **Power switch:** a slide switch in the battery positive line, so the whole
  unit is switched off at the battery. There is no separate wake pin, which is
  why deep sleep is left off in the code (see below).
- Nothing else is wired: the motion chip, Bluetooth, USB and charger are all on
  the board.

## Automatic build check

`.github/workflows/firmware.yml` compiles both sketches on every push that
touches `firmware/`, using arduino-cli with the real Seeed board package and IMU
library. It catches compile errors against the actual libraries without a board;
it does not test behaviour. You can also run it by hand from the repo's Actions
tab.

## What has been verified, and what has not

**Verified on a computer** (not the board): every Bluetooth message this
firmware builds matches the app's `protocol.ts` byte-for-byte, the CRC-32 is the
correct IEEE value, and the service UUID is encoded correctly. The host check
lives in the session notes, not the repo.

**Must be confirmed on the bench** — these depend on the real hardware and are
marked in the code:

- `power.h`: the battery-voltage divider ratio and ADC reference. Calibrate the
  reported percent against a known charge.
- Charge detection is **not** wired (the XIAO's charger has no clean status pin),
  so the "charging" flag is always false.
- Deep sleep is **on** (`ENABLE_DEEP_SLEEP` in `config.h`): after 5 idle minutes
  with no connection it powers down to save the battery, and you wake it by
  switching off and on. It will not sleep while on USB, so bench work is safe.
  Confirm the sleep-and-wake cycle once you have a unit; set the flag to 0 if you
  would rather it always advertise.
- RAM: a capture is held in memory (`MAX_SAMPLES` in `config.h`, ~60 KB at the
  default). Confirm it compiles and runs without running out of memory alongside
  the Bluetooth stack before raising it.
- The capture reads each sample when the chip signals "data ready", which paces
  it at the chip's rate; the reported rate is measured from the processor clock.
  Confirm the measured rate reads ~833 Hz on the bench.
