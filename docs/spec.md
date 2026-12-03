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
- Machine record: name, model number, type, number of decks, serial number, photo. Static and dynamic load sit under advanced data for now, filled in only when the user already knows them (owner, 2026-12-03).
- Duplicate machine setup (never serial, photo or reports). Report history per machine. Autosave on every change.
- Four reading locations per box. Left and right use the standard convention: standing at the feed end, looking downstream toward the discharge end.
- Reading flow: connect sensor, select the corner, place the sensor on it, tap Start. No baseline step (owner, 2026-12-03). Nothing is recorded before Start, and a reading with no vibration or with the sensor not on the side plate is refused.
- Report shows the motion pattern (orbit plot), g-force on X, Y and Z, a data grid for every location, and warnings for inconsistencies between corners.
- Units: millimetres by default with an in-app switch to inches. An exported PDF keeps the units showing at export.
- Advanced data: an optional section on machine setup for screen media and similar details, since they change the static weight.
- App name and logo: to be determined.

## Proposed, not yet confirmed

- Board: Seeed XIAO nRF52840 Sense (nRF52840, BLE, USB-C, charger, LSM6DS3 IMU to 16 g). Battery 400 to 500 mAh LiPo.
- Firmware: Arduino framework; 833 Hz, 16 g range, 10 s capture; raw data sent to the phone; clipping flag. No baseline step.
- App: React Native + Expo, react-native-ble-plx, SQLite on device, expo-print for PDF.
- Axes in the report: X along flow, Y vertical, Z lateral. The sensor goes on the vertical side plate, magnets against the box, turned any way round.
- Location names: Feed Left, Feed Right, Discharge Left, Discharge Right.
- Store all lengths in mm; convert only for display and at PDF export.
- Screen type fields: drive (brute force / two-mass / other), motion (linear / circular / elliptical), mounting (horizontal / inclined / multi-slope), decks 1 to 4, wet or dry, nameplate speed and stroke, static and dynamic load.
- Advanced data fields: per deck media type, opening, wire or panel size, media weight; added weight, motor power, spring type and count, feed rate, material and notes.
- Default warning limits, editable per machine: see the table in build-list.md. They come from industry articles, not manufacturer specs.

## Decided while building the app (2026-12-03)

- **Sensor orientation (owner decision).** The sensor works however it is stuck on, as long as the magnets are flat on the side plate. It finds "up" from gravity during each capture, and the corner the user picked tells it which side of the machine it is on, so flow direction and lateral follow. No arrow or UP mark to line up. Putting it on the right corner is up to the user. Detail in [ble-protocol.md](ble-protocol.md), "Axes".
- **No baseline (owner decision).** Gravity is measured inside each 10 second capture, so there is nothing to zero beforehand. Because the sensor can be at any angle, deck inclination is no longer reported. Vertical means true vertical, so on a sloped deck the stroke angle is measured from level ground, not from the deck.
- **Stroke and g-force** are taken from a sine wave fitted at the running speed, so they always satisfy the formula in the build list. Stroke is the long axis of the orbit; lateral is the peak-to-peak side movement.
- **Stroke angle** is measured from the flow direction toward up: 0 is along the deck, 90 is straight up. The angle check compares each corner with the average of the other three, or the feed end with the discharge end when the two ends differ as a pair. It is skipped on round (circular) orbits.
- **Reading quality** has three flags that can be kept: clipped, unsteady (amplitude changed more than 10% during the capture) and rough orbit (more than 20% of the movement is not at the running speed or its harmonics). Two more stop a reading being saved at all: no vibration (under 0.05 g), and sensor not on the side plate (its face leaning more than 30 degrees from vertical).
- **Old reports do not change (owner decision).** Each test stores the warning limits and nameplate speed it was judged against, fixed when its last reading is saved. Editing the machine's limits later affects new tests only.
- **Static load, dynamic load and the advanced data fields** are free text, so "4,200 kg" or "9,250 lb" can be typed as written on site.
- **Quick tests** use the starting default limits, and keep them if filed under a machine later.
- **Sending reports to the back office (owner decision).** The app can send each finished report to a central inbox so the sales technicians' readings build a fleet-wide picture. Off in the shipped app; switched on in a build by setting an endpoint. Technicians are told at first launch and can turn it off in Settings. Full detail in [back-office-sync.md](back-office-sync.md).
- **Machine location (owner decision).** Opening the reading screen is when the phone asks to use location (while using the app, or never). If allowed, each reading stores where the phone was, and the machine's position is the average of the latest test's readings. The machine screen shows the coordinates, opens them in the phone's map app, and lets the user set the position by hand ("Set to here") or clear it; a hand-set position is not overwritten by later tests. A duplicated machine starts with no position; a replaced box keeps it. The position is the phone's, good to roughly 3 to 10 m outdoors; the sensor itself has no location, so the four corners cannot be told apart on a map. Not on the PDF. A map of all machines is not built yet.
- **Demo sensor.** The app can run against a built-in pretend sensor. Its reports are labelled as demo data.
- **Bundle id** is a placeholder (`com.example.screenboxanalyzer`) in `app/src/config/brand.json`. It must be set before the first store build and cannot change afterward.

## Designed

- Bluetooth service and message format: [ble-protocol.md](ble-protocol.md). Proposed; untested on hardware.
- Database schema: `app/src/storage/db.ts`. Tables for companies, sites, areas, machines, tests, readings and settings. Every row has a device-made text id and an updated time, ready for a later sync layer. Raw captures are stored with their reading.
- PDF report layout: `app/src/report/pdf.ts`. A summary page (findings, four orbits around the box, measurement grid, change since last test, machine details), then one page per location.

## Not designed yet

- Enclosure CAD.
- Backup file format (export and import of the whole database).
- Wired USB data dump.
