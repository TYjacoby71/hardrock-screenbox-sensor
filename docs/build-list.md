# Screen Box Sensor and App: Build List

As of Dec 3, 2026. Living copy: https://claude.ai/artifact/Pwab1mHY6efZLa2jj9MM6C

## Summary

The build is one palm-sized Bluetooth sensor and one phone app for iPhone and Android, with every record stored on the phone.

- **Sensor:** a Seeed XIAO nRF52840 Sense board, a small rechargeable battery, magnets and a 3D-printed case. The board already carries the processor, Bluetooth radio, USB-C port, battery charger and a 3-axis accelerometer, so there is almost no wiring.
- **App:** one codebase (React Native with Expo) that builds for both phones. Data lives in a database on the device. Reports export and send as PDF.
- **Method:** one sensor, moved to four locations per box: Feed Left, Feed Right, Discharge Left, Discharge Right. The app compares the four and flags differences.
- **Later:** the data layer is written so a cloud backup or paid tier can be added without rebuilding the app.

Estimated parts cost for the first prototype is about $60 to $80, plus filament. Store accounts are extra and only needed when the app is published.

## Sensor parts list

One board does most of the work, so the list is short. Only the board price was checked against the maker's page; the rest are approximate.

| Part | Qty | Approx. cost (USD) | Why |
| --- | --- | --- | --- |
| [Seeed XIAO nRF52840 Sense, pre-soldered](https://www.seeedstudio.com/Seeed-Studio-XIAO-nRF52840-Sense-Pre-Soldered-p-6330.html) | 2 (one spare) | $16.90 each | Processor, Bluetooth, USB-C, battery charger and a 6-axis motion sensor reading up to 16 g, on a 21 x 17.5 mm board |
| 3.7 V LiPo battery with protection circuit, 400 to 500 mAh | 1 | about $8 | Roughly a full day or more of testing per charge |
| Mini slide switch | 1 | about $1 | Power on and off |
| Neodymium pot magnets, about 25 mm, countersunk or threaded | 4 | about $14 | Hold the sensor to the side plate |
| M3 heat-set brass inserts and M3 screws | 1 kit | about $8 | Close the case and fasten the magnets |
| O-ring cord or silicone sealant, USB-C dust plug | 1 | about $5 | Keep dust and wash-down water out |
| PETG or ASA filament | part roll | on hand | PLA softens in a hot truck |
| Epoxy or neutral-cure silicone, small foam pad | 1 | about $5 | Bed the board rigidly, cushion the battery |
| Steel lanyard or tether with clip | 1 | about $5 | Stops a dropped sensor from falling into the screen |

**Optional upgrade:** an Adafruit LSM6DSO32 breakout reads up to 32 g. Add it only if the firmware reports clipping at 16 g on high-energy machines. Price not checked.

**Not needed:** a custom circuit board, a separate Bluetooth module, a separate charger.

## Enclosure and mounting

The case has one job beyond protection: the sensor chip must move exactly as the side plate moves. Anything loose or springy between them corrupts the reading.

- **Size target:** about 70 x 45 x 25 mm, under 100 g finished.
- **Two pieces:** a thick flat base (4 mm) and a lid, closed with M3 screws into heat-set inserts, sealed with an O-ring or silicone bead.
- **Board mounting:** bed the board flat against the base with epoxy or silicone. No tall standoffs, which flex.
- **Magnets:** four pot magnets in the base corners, flush with or 0.5 mm proud of the bottom face, each held by a screw. At 100 g and 6 g of vibration the shaking force is under 6 N (about 1.3 lb), so four 25 mm magnets hold with a wide margin.
- **Orientation marks:** none needed. The sensor sits on the vertical side plate with the magnets against the box, turned any way round; the app finds up from gravity and the side of the machine from the corner picked. A mark on the lid showing which face goes outward is enough.
- **Openings:** USB-C port with a dust plug, a small window for the status light, a recessed power switch, an eyelet for the tether.
- **Battery:** in its own foam-lined pocket with the wires strain-relieved.
- **Print settings:** PETG or ASA, 4 walls, 40% infill or more, base printed flat on the bed.

**Watch for:** magnets will not hold on stainless steel, rubber-lined or heavily built-up side plates. Carry a thin steel pad with adhesive backing, or a small clamp, for those machines.

## Firmware build

The sensor stays simple: it records raw motion and hands it to the phone, which does the math. Improving the analysis later then needs only an app update, not a reflash of every sensor.

1. **Capture:** read all three axes at 833 samples per second on the 16 g range for 10 seconds. That covers screens from slow units up to high-frequency machines near 3,600 rpm.
2. **Bluetooth commands:** start capture, send capture, battery level, sensor ID, firmware version.
3. **No baseline step.** The app takes the gravity direction from each capture and uses it to work out which way up the sensor is.
4. **Live preview:** send a quick g-force and speed estimate twice a second so the placement screen shows the sensor is seated.
5. **Clipping flag:** mark any capture where a reading hit the 16 g ceiling, so the report never shows a silently cut-off number.
6. **Status light:** blinking blue for ready to pair, solid blue for connected, green while capturing, red for low battery.
7. **USB-C:** charging, firmware updates by dragging a file onto the board, and a wired data dump as the fallback where Bluetooth is blocked.
8. **Power:** sleep after 5 idle minutes; wake on the switch.

Written in the Arduino framework with Seeed's board package. A 10-second capture is about 50 KB and transfers in a few seconds.

## App build

One codebase builds both the iPhone and Android apps, and all data stays in a database on the phone. The nine screens are in [docs/wireframe](wireframe/README.md).

| Piece | Choice | What it does |
| --- | --- | --- |
| Framework | React Native with Expo | One codebase for iPhone and Android |
| Bluetooth | react-native-ble-plx | Finds, pairs with and reads the sensor |
| Storage | SQLite on the device | Companies, sites, areas, machines, tests, readings |
| Photos | App file storage | Nameplate and machine photos |
| Charts | SVG drawn in the app | Orbit plots and trend lines |
| PDF | expo-print plus the phone's share sheet | Export, email, text or save a report |
| Builds | Expo's cloud build service | Produces both store builds without owning a Mac |

**Data structure:** Company, then Site, then Area, then Machine, then Test, then four Readings. Each Reading keeps its raw capture, so old tests can be re-analysed when the math improves.

**Rules built in:**

- Every change saves as it is made; leaving a screen never loses work.
- A test needs only a name and a description. A quick test can be filed under a machine later.
- Duplicate copies a machine's setup and warning limits, never its serial number, photo or reports.
- Replacing a box archives the old serial number with its reports and starts a clean record in the same spot.
- Report history per machine, with a trend line per location.
- Backup file: export and import the whole database, since a lost phone otherwise means lost data.
- Units: millimetres by default, with a switch to inches inside the app. Values are stored in millimetres and converted only for display. An exported PDF keeps the units showing at export.
- Advanced data: an optional section on machine setup, closed by default, for per-deck media (type, opening, wire or panel size, weight), added weight, motor power, springs, feed rate and material. Media changes the static weight, so it is recorded with the machine.

**Built for later:** storage sits behind one layer, so cloud backup, accounts and a paid tier can be added without rewriting screens.

**Store costs (from memory, check current):** Apple developer account about $99 a year, Google Play about $25 once.

## Measurement method and warning rules

The app reports everything in the reference readout (see [reference/example-readout.md](reference/example-readout.md)), then adds the corner-to-corner comparison and warnings that readout leaves to the reader.

**Matched from the reference readout:**

- Per location: g-force, lateral g, stroke, rpm, vibrating frequency, stroke angle.
- Per axis (along flow, vertical, lateral): peak acceleration and stroke.
- Three charts per location: orbit plot in mm, frequency spectrum to 200 Hz, movement over time.
- An overview page with four orbit plots around a box diagram showing feed, discharge and flow direction.
- The reference sensor samples about 780 times a second; ours samples 833.

**How the numbers are made:** the dominant frequency gives speed (rpm = Hz x 60). Stroke comes from converting acceleration to movement at that frequency: g = (stroke / 2) x (2 x pi x Hz)^2 / 9.81, with stroke in metres. Check: 3.6 mm at 14.9 Hz works out to 1.6 g, which agrees with the reference readout.

**Added beyond the reference:**

- Warnings and cautions written in plain words at the top of the report.
- A side-by-side grid of all four locations with each one's difference from the average.
- Left-side and right-side orbits drawn the same way round. The reference shows them mirrored because the sensor faces the opposite direction on each side plate.
- Change since the last report, and a trend line per location.
- The sensor can be stuck on any way round; the reference needs it lined up.

**Starting warning limits (editable per machine):**

| Check | Caution | Warning | Basis |
| --- | --- | --- | --- |
| Stroke, each corner against the four-corner average | over 5% | over 10% | [5% guide](https://www.screenerking.com/blogs/news/vibrating-screen-bearing-failure-detection), [10% guide](https://f7i.ai/blog/vibrating-screen-excitation-frequency-analysis-the-operational-guide-for-reliability-engineers) |
| Lateral movement | over 1.5 mm (default) | over 2.0 mm or 25% of stroke | [Monitoring guide](https://f7i.ai/blog/beyond-bearings-a-reliability-engineers-guide-to-vibrating-screen-monitoring-in-mineral-processing) |
| G-force | outside 3 to 6 g | none | [Typical range](https://www.chemicalprocessing.com/home/article/11310315/give-vibratory-screens-a-fair-shake-chemical-processing) |
| Speed against nameplate | over 2.5% | over 5% | Starting default, no source |
| Stroke angle, corner to corner | over 5 degrees | over 10 degrees | Starting default, no source |
| Sensor clipping or unsteady signal | any | none | Reading quality check |

These limits come from industry articles, not manufacturer specifications. Replace them with the screen maker's numbers wherever those are available.

**Run against the reference readout,** these rules would raise three cautions: Left Feed stroke is 6.2% under the average; g-force is 1.6 to 1.7 g at every corner, under the typical range; and stroke angle is about 46 degrees at the feed end against 54 to 56 at the discharge end. Right Feed also shows a rough, widened orbit, which the app would mark for a re-read with the sensor reseated.

## Build order

Build the sensor and the app side by side, and prove the numbers against the existing sensor before trusting any warning.

1. Order parts: two boards, battery, magnets, hardware.
2. Bench firmware: board on USB, streaming motion data. Confirm it reads 1 g at rest on each axis.
3. App foundation: company, site, area and machine screens, setup form, storage, autosave, duplicate.
4. Bluetooth link and the four-location reading flow.
5. Analysis and report screens.
6. Side-by-side validation: our sensor and the existing sensor on the same corner of the same machine, on two or three boxes. Target agreement within 5% on stroke, g-force and rpm.
7. PDF export and send.
8. Case print, magnet pull test, first field trial.
9. Backup export and import, then store builds.

## Decisions

- **Left and right:** standing at the feed end, looking downstream toward the discharge end. This is the standard way screen makers name the sides.
- **Units:** millimetres by default, in-app switch to inches, PDFs fixed at export.
- **Advanced data:** optional section on machine setup, as described above.
- **App name and PDF logo:** to be determined. Keep both in one config location so they can be dropped in late.

**Kept separate from the existing product:** the app uses its own name, layout, report design and code. No third-party branding or software is reused. Have a lawyer confirm before selling it; this is not legal advice.
