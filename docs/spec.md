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

## Decided while building the app (2026-12-03), for the owner to confirm

- **Sensor orientation.** The FLOW arrow always points at the discharge end. On one side of the machine the sensor is then upside down; the app detects that from gravity and corrects it. Reason and detail in [ble-protocol.md](ble-protocol.md), "Axes".
- **Baseline.** Taken off the machine as in the wireframe, it works as a sensor health check (should read 1.00 g). Deck inclination comes from gravity during each capture instead.
- **Stroke and g-force** are taken from a sine wave fitted at the running speed, so they always satisfy the formula in the build list. Stroke is the long axis of the orbit; lateral is the peak-to-peak side movement.
- **Stroke angle** is measured from the flow direction toward up: 0 is along the deck, 90 is straight up. The angle check compares each corner with the average of the other three, or the feed end with the discharge end when the two ends differ as a pair. It is skipped on round (circular) orbits.
- **Reading quality** has three flags: clipped, unsteady (amplitude changed more than 10% during the capture) and rough orbit (more than 20% of the movement is not at the running speed or its harmonics).
- **Warning limits on old reports** follow the machine's current limits. They are not frozen at test time. An exported PDF is of course fixed.
- **Static load, dynamic load and the advanced data fields** are free text, so "4,200 kg" or "9,250 lb" can be typed as written on site.
- **Quick tests** use the starting default limits until they are filed under a machine.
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
