# Working spec

As of 2026-12-03. This is the short source of truth. Detail lives in [build-list.md](build-list.md) and the screens in [wireframe/](wireframe/README.md).

## Confirmed by the owner

- App runs on both iPhone and Android.
- Sensor uses off-the-shelf electronics in a 3D-printed case, mounted with magnets. Hardware is built by the owner.
- Sensor has a USB port for charging and data, and connects over Bluetooth.
- Reports export and send as PDF from the app.
- All data stored on the device. No server now. Must be expandable to cloud backup or a paid tier later.
- Hierarchy: Company > Site > Area > Machine > Test > 4 Readings.
- A test needs only a name and a description. Machine setup can be filled in before or after.
- Machine record: name, model number, type, number of decks, static load (dynamic optional), serial number, photo.
- Duplicate machine setup (never serial, photo or reports). Report history per machine. Autosave on every change.
- Four reading locations per box. Left and right use the standard convention: standing at the feed end, looking downstream toward the discharge end.
- Reading flow: connect sensor, baseline, "place sensor on location", start when in place.
- Report shows the motion pattern (orbit plot), g-force on X, Y and Z, a data grid for every location, and warnings for inconsistencies between corners.
- Units: millimetres by default with an in-app switch to inches. An exported PDF keeps the units showing at export.
- Advanced data: an optional section on machine setup for screen media and similar details, since they change the static weight.
- App name and logo: to be determined.

## Proposed, not yet confirmed

- Board: Seeed XIAO nRF52840 Sense (nRF52840, BLE, USB-C, charger, LSM6DS3 IMU to 16 g). Battery 400 to 500 mAh LiPo.
- Firmware: Arduino framework; 833 Hz, 16 g range, 10 s capture; raw data sent to the phone; baseline step stores gravity direction; clipping flag.
- App: React Native + Expo, react-native-ble-plx, SQLite on device, expo-print for PDF.
- Axes: X along flow, Y vertical, Z lateral. Sensor on the vertical side plate, FLOW arrow toward discharge.
- Location names: Feed Left, Feed Right, Discharge Left, Discharge Right.
- Store all lengths in mm; convert only for display and at PDF export.
- Screen type fields: drive (brute force / two-mass / other), motion (linear / circular / elliptical), mounting (horizontal / inclined / multi-slope), decks 1 to 4, wet or dry, nameplate speed and stroke, static and dynamic load.
- Advanced data fields: per deck media type, opening, wire or panel size, media weight; added weight, motor power, spring type and count, feed rate, material and notes.
- Default warning limits, editable per machine: see the table in build-list.md. They come from industry articles, not manufacturer specs.

## Not designed yet

- Bluetooth service and message format between sensor and app.
- Database schema.
- PDF report layout.
- Enclosure CAD.
