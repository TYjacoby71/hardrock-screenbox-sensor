# App

The phone app for iPhone and Android: one codebase, React Native with Expo. It stores everything on the phone, talks to the sensor over Bluetooth, and exports reports as PDF.

The nine wireframe screens are built and working, plus Settings, Sensor and Unfiled quick tests. Until the real sensor exists, the app has a **demo sensor** that makes up realistic readings, so every screen and the PDF can be tried now.

## What you need on your computer

1. **Node.js 20 or newer.** Download the "LTS" installer from https://nodejs.org and run it. To check, open a terminal (Terminal on Mac, PowerShell on Windows) and type `node -v`.
2. **This repository**, downloaded or cloned.

## First run (in a web browser, no phone needed)

In a terminal:

```bash
cd app
npm install        # once; downloads the libraries, takes a few minutes
npm run web        # starts the app and opens it in your browser
```

Then in the app: **Connect** > **Use the demo sensor**, add a company, site, area and machine, and start a test. The browser version is for trying things out. Bluetooth and the camera only work on a phone.

## Running on a real phone

The Bluetooth library is native code, so the ordinary "Expo Go" app from the store cannot run this app with a real sensor. You make a **development build** once, install it on the phone, and after that code changes load into it in seconds.

1. Make a free account at https://expo.dev.
2. In a terminal, inside `app/`:

   ```bash
   npm install -g eas-cli
   eas login
   eas build --profile development --platform android
   ```

   Expo builds the app on its servers (about 15 minutes) and gives a link and QR code. Open it on the Android phone and install the file.
3. Start the app's server on your computer and open the installed app on the phone (same Wi-Fi):

   ```bash
   npx expo start --dev-client
   ```

**iPhone** is the same with `--platform ios`, but Apple requires a paid Apple Developer account (about $99 a year) before any app can be installed on a real iPhone. `eas build` walks you through signing in to it.

To give the app to someone else for testing without the server running, use `eas build --profile preview --platform android`. Store builds use `--profile production`.

## Checking the code

```bash
npm test             # 39 tests: measurement math, warning rules, sensor messages, report
npm run typecheck    # catches mistakes in the code without running it
```

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/config/brand.json` | App name, logo file and bundle id. **Change the name and logo here only.** |
| `src/app/` | The screens. Each file is one screen (Expo Router). |
| `src/analysis/` | The measurement math and warning rules. Pure functions with tests; no screen or Bluetooth code. |
| `src/sensor/` | The Bluetooth message format, the real Bluetooth link, and the demo sensor. |
| `src/storage/` | The on-device database. Screens only read and write through `src/storage/index.ts`. |
| `src/report/` | Charts, the report contents and the PDF layout. |
| `src/location/` | Asks the phone where it is, for the machine's map position. Optional: returns nothing if the user says no. |
| `src/sync/` | Sends finished reports to a back-office inbox. Off until a build sets an endpoint. See docs/back-office-sync.md. |
| `src/ui/` | Shared buttons, form fields and colours. |

| Screen | File |
| --- | --- |
| 1 Home | `src/app/index.tsx` |
| 2 Company: sites and areas | `src/app/company/[id].tsx` |
| 3 Area: machines | `src/app/area/[id].tsx` |
| 4 Machine and history | `src/app/machine/[id]/index.tsx` |
| 5 Machine setup | `src/app/machine/[id]/setup.tsx` |
| 6 Test | `src/app/test/[id]/index.tsx` |
| 7 Take a reading | `src/app/test/[id]/read.tsx` |
| 8 Report | `src/app/test/[id]/report.tsx` |
| 9 Location detail | `src/app/test/[id]/detail.tsx` |
| Sensor, Settings, Unfiled quick tests | `src/app/sensor.tsx`, `settings.tsx`, `unfiled.tsx` |

## How it behaves

- **Autosave.** Every field saves a moment after you stop typing and when you leave it. There is no Save button to forget.
- **Units.** Lengths are stored in millimetres. The mm/in switch (Report screen and Settings) only changes what is shown. A PDF keeps the units showing when it was exported.
- **Left and right** are named standing at the feed end, looking downstream.
- **Raw captures** are kept with every reading. "Export raw data" on the location screen shares one as a spreadsheet file, and old readings can be re-analysed when the math improves.
- **Duplicate** copies setup, warning limits and advanced data; never the serial number, photo or reports.
- **Box replaced** (Machine > More) archives the old box with its serial number and reports and starts a clean record with the same setup.

## Not built yet

- Backup file: export and import of the whole database (build order step 9).
- Wired USB data dump as a fallback where Bluetooth is blocked.
- Re-analyse all old readings from a button (the storage function exists; no button yet).
- The real Bluetooth link is written to `docs/ble-protocol.md` but has never talked to hardware, because the firmware does not exist yet. Expect to adjust it during the first bench test.
