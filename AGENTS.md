# Handoff notes for coding agents

This repository holds a vibration sensor for shaker screen boxes and the phone app that reads it. No code exists yet. The design is in `docs/`.

## Read first, in this order

1. `docs/spec.md`: what is confirmed, what is only proposed, what is not designed.
2. `docs/build-list.md`: parts, firmware behaviour, app architecture, measurement math, warning limits, build order.
3. `docs/wireframe/README.md` and the `.dc.html` files: every screen, field and option.
4. `docs/reference/example-readout.md`: real numbers our report must be able to reproduce.

## Layout

- `firmware/`: sensor code for the Seeed XIAO nRF52840 Sense (Arduino framework).
- `app/`: React Native + Expo app for iPhone and Android.
- `docs/`: design documents. Update them when a decision changes.

## Ground rules

- Items under "Proposed, not yet confirmed" in the spec may change. Raise it with the owner before building far on one.
- All data stays on the device. Put storage behind one module so a sync layer can be added later.
- Store lengths in millimetres. Convert only for display and at PDF export.
- Left and right are named standing at the feed end, looking downstream.
- The sensor sends raw samples; analysis happens in the app. Keep the analysis in a pure, unit-tested module with no UI or Bluetooth dependencies.
- Keep every raw capture with its reading so tests can be re-analysed.
- App name and logo are undecided. Read them from one config file.
- Use our own names, layouts and report design. Do not copy any third-party product's branding, screens or code.
- The owner is self-taught and builds the hardware by hand. Explain steps plainly and keep setup instructions complete.

## Suggested first tasks

1. Write `docs/ble-protocol.md`: Bluetooth service, commands (zero, start capture, send capture, battery, sensor ID, firmware version) and the capture transfer format.
2. Firmware bench build: stream three-axis samples at 833 Hz over USB serial and confirm 1 g at rest on each axis.
3. Analysis module with tests: from raw samples to frequency, rpm, stroke, angle, per-axis g and stroke. Check it against `docs/reference/example-readout.md`.
4. App skeleton: database schema and the company, site, area, machine and setup screens with autosave and duplicate.
