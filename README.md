# hardrock-screenbox-sensor

Hard Rock screen box sensor project: a magnet-mounted Bluetooth vibration sensor for shaker screen boxes, and the phone app that reads it, stores tests on the device and produces PDF reports.

Status: the app is built and runs against a demo sensor. The firmware is not written yet.

## Modules

- `firmware/` — sensor-side code
- `app/` — downloadable app ([how to run it](app/README.md))
- `docs/` — design documents

## Documents

- [docs/spec.md](docs/spec.md) — confirmed decisions and open items
- [docs/build-list.md](docs/build-list.md) — parts, case, firmware, app, measurement rules, build order
- [docs/wireframe/](docs/wireframe/README.md) — the nine app screens
- [docs/ble-protocol.md](docs/ble-protocol.md) — Bluetooth messages between sensor and app
- [docs/reference/example-readout.md](docs/reference/example-readout.md) — reference numbers from the existing sensor
- [AGENTS.md](AGENTS.md) — handoff notes for coding agents
