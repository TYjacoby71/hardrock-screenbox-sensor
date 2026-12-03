# Bluetooth protocol: sensor to app

Version 1, as of 2026-12-03. Status: **proposed**. The app side is written and tested against a demo sensor (`app/src/sensor/`); no firmware has used it yet. Change this document and `app/src/sensor/protocol.ts` together.

All multi-byte numbers are little-endian (low byte first), which is the native order of the nRF52840.

## Advertising

- Device name: `SB-` followed by a two-digit number, for example `SB-01`. The app lists only devices whose name starts with `SB-`.
- The advertisement includes the service UUID below, so the app can filter its scan.

## Service and characteristics

| Item | UUID | Direction | Type |
| --- | --- | --- | --- |
| Service | `7b1e0001-5d3c-4e8a-a1f2-9c6b3d2e4f10` | | |
| Command | `7b1e0002-5d3c-4e8a-a1f2-9c6b3d2e4f10` | app to sensor | write with response |
| Status | `7b1e0003-5d3c-4e8a-a1f2-9c6b3d2e4f10` | sensor to app | notify |
| Data | `7b1e0004-5d3c-4e8a-a1f2-9c6b3d2e4f10` | sensor to app | notify |

The app asks for an MTU of 247 bytes when it connects. That leaves 244 bytes per notification: a 2-byte packet number and 40 samples. If the phone grants less, the firmware sends fewer samples per packet and says how many in the capture header.

## Commands (app writes to Command)

Byte 0 is the command. Extra bytes follow where shown.

| Code | Name | Extra bytes | What the sensor does |
| --- | --- | --- | --- |
| `0x01` | ZERO | none | Averages about 1 second of samples while held still. Replies with BASELINE. |
| `0x02` | CAPTURE | 1: seconds (1 to 30, normally 10) | Records at 833 Hz into memory. Replies STATE (capturing), then CAPTURE_READY. |
| `0x03` | SEND | 2: first packet number to send | Sends Data packets from that packet to the end, then TRANSFER_DONE. |
| `0x04` | CANCEL | none | Stops a capture or transfer. Replies STATE (idle). |
| `0x05` | PREVIEW | 1: 1 on, 0 off | While on, sends PREVIEW twice a second. |
| `0x06` | GET_INFO | none | Replies INFO, then STATE. |

## Status messages (sensor notifies on Status)

Byte 0 is the message type.

**`0x10` INFO**, 11 bytes

| Byte | Size | Meaning |
| --- | --- | --- |
| 1 | 1 | Protocol version. This document is 1. The app refuses a sensor with a different number. |
| 2 | 2 | Sensor number: 1 for `SB-01`. |
| 4 | 3 | Firmware version: major, minor, patch. |
| 7 | 1 | Full-scale range in g: 16. |
| 8 | 2 | Nominal sample rate in Hz: 833. |
| 10 | 1 | Battery, 0 to 100 percent. |

**`0x11` STATE**, 4 bytes. Sent whenever the state changes, and at least once a minute.

| Byte | Size | Meaning |
| --- | --- | --- |
| 1 | 1 | 0 idle, 1 zeroing, 2 capturing, 3 capture ready, 4 sending. |
| 2 | 1 | Battery, percent. |
| 3 | 1 | Flags: bit 0 charging, bit 1 low battery. |

**`0x12` PREVIEW**, 6 bytes

| Byte | Size | Meaning |
| --- | --- | --- |
| 1 | 2 | Rough g-force x 100 (350 means 3.50 g). Half the peak-to-peak of the largest axis over the last half second is enough. |
| 3 | 2 | Rough speed in rpm, from zero crossings of the largest axis. |
| 5 | 1 | 1 when the last few values agree with each other (the sensor is seated), else 0. |

**`0x13` BASELINE**, 10 bytes

| Byte | Size | Meaning |
| --- | --- | --- |
| 1 | 2 x 3 | Average X, Y, Z in raw counts, signed. |
| 7 | 2 | Noise: largest peak-to-peak on any axis during the second, in counts. |
| 9 | 1 | 1 if the sensor was still (noise under about 0.05 g), else 0. |

**`0x14` CAPTURE_READY**, 17 bytes

| Byte | Size | Meaning |
| --- | --- | --- |
| 1 | 4 | Number of samples recorded. |
| 5 | 4 | **Measured** sample rate in thousandths of a hertz (833412 means 833.412 Hz). |
| 9 | 1 | Flags: bit 0 clipped (a sample reached the 16 g ceiling). |
| 10 | 4 | CRC-32 of all the sample bytes, in the order they are sent. |
| 14 | 2 | Number of Data packets. |
| 16 | 1 | Samples per Data packet (40 at MTU 247). |

**`0x15` TRANSFER_DONE**, 3 bytes: byte 1, 2 bytes, packets sent in this pass.

**`0x1F` ERROR**, 3 bytes: byte 1 the command that failed, byte 2 the reason.

| Reason | Meaning |
| --- | --- |
| 1 | Busy: capturing or sending. |
| 2 | No capture in memory. |
| 3 | Command or argument not understood. |
| 4 | The motion chip is not responding. |
| 5 | The sensor moved during ZERO. |

## Data packets (sensor notifies on Data)

| Byte | Size | Meaning |
| --- | --- | --- |
| 0 | 2 | Packet number, starting at 0. |
| 2 | 6 per sample | X, Y, Z as signed 16-bit raw counts. |

A 10-second capture is about 8,330 samples: 50 KB in about 209 packets. The firmware should pace notifications to what the Bluetooth stack accepts and retry when its buffer is full.

**Lost packets.** Notifications are not acknowledged. The app tracks which packet numbers arrived. After TRANSFER_DONE, if any are missing it sends SEND again with the first missing packet number, up to three more times, then checks the CRC-32 (the common zip/Ethernet one, polynomial `0xEDB88320`) over the whole capture.

## Things the firmware must get right

- **Report the measured sample rate, not 833.** The motion chip's clock is only accurate to a few percent, and speed and stroke both depend on it. Time the capture with the processor's own clock: rate = (samples - 1) / (time of last sample - time of first sample). The existing commercial sensor does the same (it reports 780.2 Hz).
- **Raw counts.** Send what the chip gives, on the 16 g range: 1 count = 16 / 32768 g. No filtering, no gravity removal. The app does the math, so it can improve without reflashing sensors.
- **Clipping.** Set the clipped flag if any sample is within a few counts of +32767 or -32768.
- **Keep the capture in memory** until the next CAPTURE, so the app can ask for missing packets.

## Axes and how the sensor sits on the machine

The firmware reports three axes that are fixed to the enclosure:

- **Z** out of the lid, away from the machine. This one matters.
- **X** and **Y** flat in the plane of the base, at right angles to each other, forming a right-handed set with Z (X across, Y up, Z toward you when looking at the lid). Which way they point on the enclosure does not matter.

The magnets always go against the side plate and the lid always faces away from the machine. Beyond that the sensor can be turned any way round. The app works out the rest from two things:

1. **Gravity.** Over a 10 second capture the vibration averages out and gravity is left. That gives the direction of "up" in the sensor's X-Y plane, and the app rotates the data so Y is vertical.
2. **The corner the user picked.** On a right-side location, flow runs one way across the sensor's face; on a left-side location it runs the other way. The app flips the along-flow and lateral axes for left-side locations, so every orbit is drawn the same way round, discharge to the right.

So there is no arrow to line up. If the reading is recorded against the wrong side of the machine, that corner's orbit comes out mirrored and the stroke-angle check flags it.

Two limits follow from this:

- If gravity is mostly along Z (the lid leaning more than 30 degrees from vertical), the sensor is not on a side plate and the app refuses the reading.
- "Up" is true vertical. On a sloped deck the stroke angle is therefore measured from level ground, not from the deck, and deck inclination cannot be measured.

## Baseline (not used)

There is no baseline step. Gravity is taken from inside each capture, so nothing recorded before the user taps Start can affect a reading. The ZERO command and BASELINE message stay in the tables above as an optional bench check (a good sensor at rest reads 1.00 g in total); the app does not send ZERO and the first firmware can leave it out.

## Not covered yet

- Wired USB data dump (the fallback where Bluetooth is blocked). Proposed: the same messages over USB serial.
- Setting the sensor number, and firmware update over Bluetooth. Firmware updates are by USB drag-and-drop for now.
- Sleep after 5 idle minutes needs no message: the connection simply drops and the app shows "No sensor connected".
