# Handoff notes for coding agents

This repository holds a vibration sensor for shaker screen boxes and the phone app that reads it. The app is built (`app/`). The firmware is written (`firmware/`) but not yet compiled for the board or flashed — its Bluetooth message format is checked against the app, but the hardware-specific parts (battery, deep sleep, RAM, measured rate) still need bench confirmation; see `firmware/README.md`. The design is in `docs/`.

## Read first, in this order

1. `docs/spec.md`: what is confirmed, what is only proposed, what is not designed.
2. `docs/build-list.md`: parts, firmware behaviour, app architecture, measurement math, warning limits, build order.
3. `docs/wireframe/README.md` and the `.dc.html` files: every screen, field and option.
4. `docs/reference/example-readout.md`: real numbers our report must be able to reproduce.
5. `docs/ble-protocol.md`: the Bluetooth messages. `app/src/sensor/demoSensor.ts` is a working model of the sensor.
6. `app/README.md` and `app/AGENTS.md`: how to run the app, where things are, and Expo-specific rules.

## Layout

- `firmware/`: sensor code for the Seeed XIAO nRF52840 Sense (Arduino framework). `bench_test/` proves the motion chip over serial (build step 1); `screenbox_sensor/` is the real Bluetooth firmware (step 2).
- `app/`: React Native + Expo app for iPhone and Android.
- `docs/`: design documents. Update them when a decision changes.
- `supabase/`: the optional back-office inbox (a table and an Edge Function) that receives finished reports. Not deployed; see `supabase/README.md`.

## Ground rules

- Items under "Proposed, not yet confirmed" in the spec may change. Raise it with the owner before building far on one.
- All data stays on the device. Put storage behind one module so a sync layer can be added later.
- Store lengths in millimetres. Convert only for display and at PDF export.
- Left and right are named standing at the feed end, looking downstream.
- The sensor sends raw samples; analysis happens in the app. Keep the analysis in a pure, unit-tested module with no UI or Bluetooth dependencies.
- Keep every raw capture with its reading so tests can be re-analysed.
- Location is optional. Everything must work when the user refuses it. The phone's location goes through `app/src/location/index.ts` only.
- App name and logo are undecided. Read them from one config file.
- Use our own names, layouts and report design. Do not copy any third-party product's branding, screens or code.
- The owner is self-taught and builds the hardware by hand. Explain steps plainly and keep setup instructions complete.

## Working on the app

- Run `npm test` and `npm run typecheck` in `app/` before calling anything done.
- Screens read and write only through `app/src/storage/index.ts`. `app/src/analysis/` imports nothing from the UI, storage or sensor code.
- When the analysis math changes results, bump `ANALYSIS_VERSION` in `app/src/analysis/analyze.ts`.
- This cloud environment cannot reach Expo's servers. Use `EXPO_OFFLINE=1 npx expo install <package>` to add packages.

## Next tasks

1. Firmware bench build: stream three-axis samples at 833 Hz over USB serial and confirm 1 g at rest on each axis.
2. Firmware Bluetooth service to `docs/ble-protocol.md`, then first connection from a development build of the app.
3. Side-by-side validation against the existing sensor on two or three boxes. Target agreement within 5% on stroke, g-force and rpm.
4. Backup export and import, then store builds.
