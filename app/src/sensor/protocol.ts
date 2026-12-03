/**
 * Bluetooth message format between the sensor and the app.
 * The written description is docs/ble-protocol.md. Keep the two in step.
 * Pure functions on bytes: no Bluetooth library is imported here.
 */

export const PROTOCOL_VERSION = 1;

export const SERVICE_UUID = '7b1e0001-5d3c-4e8a-a1f2-9c6b3d2e4f10';
/** App to sensor, write with response. */
export const COMMAND_UUID = '7b1e0002-5d3c-4e8a-a1f2-9c6b3d2e4f10';
/** Sensor to app, notify. Small status messages. */
export const STATUS_UUID = '7b1e0003-5d3c-4e8a-a1f2-9c6b3d2e4f10';
/** Sensor to app, notify. Capture samples. */
export const DATA_UUID = '7b1e0004-5d3c-4e8a-a1f2-9c6b3d2e4f10';

export const Command = {
  ZERO: 0x01,
  CAPTURE: 0x02,
  SEND: 0x03,
  CANCEL: 0x04,
  PREVIEW: 0x05,
  GET_INFO: 0x06,
} as const;

export const Status = {
  INFO: 0x10,
  STATE: 0x11,
  PREVIEW: 0x12,
  BASELINE: 0x13,
  CAPTURE_READY: 0x14,
  TRANSFER_DONE: 0x15,
  ERROR: 0x1f,
} as const;

export const SensorState = { IDLE: 0, ZEROING: 1, CAPTURING: 2, READY: 3, SENDING: 4 } as const;

export const ErrorCode = {
  BUSY: 1,
  NO_CAPTURE: 2,
  BAD_ARGUMENT: 3,
  SENSOR_FAULT: 4,
  MOVED_DURING_ZERO: 5,
} as const;

export const ERROR_TEXT: Record<number, string> = {
  1: 'The sensor is busy. Wait a moment and try again.',
  2: 'The sensor has no reading to send. Start the reading again.',
  3: 'The sensor did not understand the request. The app and sensor firmware may not match.',
  4: 'The motion chip in the sensor is not responding. Switch the sensor off and on.',
  5: 'The sensor moved during the baseline. Hold it still and try again.',
};

export const BYTES_PER_SAMPLE = 6;

export interface SensorInfo {
  protocolVersion: number;
  /** The number in the sensor's name: 1 for SB-01. */
  sensorNumber: number;
  firmware: string;
  fullScaleG: number;
  nominalRateHz: number;
  batteryPct: number;
}

export interface StateMsg { state: number; batteryPct: number; charging: boolean; lowBattery: boolean }
export interface PreviewMsg { gForce: number; rpm: number; steady: boolean }
export interface BaselineMsg { x: number; y: number; z: number; noiseCounts: number; still: boolean }
export interface CaptureReadyMsg {
  sampleCount: number;
  sampleRateHz: number;
  clipped: boolean;
  crc32: number;
  packetCount: number;
  samplesPerPacket: number;
}

export type StatusMessage =
  | ({ type: 'info' } & SensorInfo)
  | ({ type: 'state' } & StateMsg)
  | ({ type: 'preview' } & PreviewMsg)
  | ({ type: 'baseline' } & BaselineMsg)
  | ({ type: 'captureReady' } & CaptureReadyMsg)
  | { type: 'transferDone'; packetsSent: number }
  | { type: 'error'; opcode: number; code: number }
  | { type: 'unknown'; id: number };

// ---- Commands (app side) ----

export const encodeZero = () => Uint8Array.of(Command.ZERO);
export const encodeCapture = (seconds: number) => Uint8Array.of(Command.CAPTURE, Math.max(1, Math.min(30, Math.round(seconds))));
export const encodeSend = (fromPacket = 0) => Uint8Array.of(Command.SEND, fromPacket & 0xff, (fromPacket >> 8) & 0xff);
export const encodeCancel = () => Uint8Array.of(Command.CANCEL);
export const encodePreview = (on: boolean) => Uint8Array.of(Command.PREVIEW, on ? 1 : 0);
export const encodeGetInfo = () => Uint8Array.of(Command.GET_INFO);

// ---- Status messages ----

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

export function parseStatus(bytes: Uint8Array): StatusMessage {
  const v = view(bytes);
  const id = bytes[0];
  try {
    switch (id) {
      case Status.INFO:
        return {
          type: 'info',
          protocolVersion: v.getUint8(1),
          sensorNumber: v.getUint16(2, true),
          firmware: `${v.getUint8(4)}.${v.getUint8(5)}.${v.getUint8(6)}`,
          fullScaleG: v.getUint8(7),
          nominalRateHz: v.getUint16(8, true),
          batteryPct: v.getUint8(10),
        };
      case Status.STATE: {
        const flags = v.getUint8(3);
        return { type: 'state', state: v.getUint8(1), batteryPct: v.getUint8(2), charging: !!(flags & 1), lowBattery: !!(flags & 2) };
      }
      case Status.PREVIEW:
        return { type: 'preview', gForce: v.getUint16(1, true) / 100, rpm: v.getUint16(3, true), steady: v.getUint8(5) === 1 };
      case Status.BASELINE:
        return { type: 'baseline', x: v.getInt16(1, true), y: v.getInt16(3, true), z: v.getInt16(5, true), noiseCounts: v.getUint16(7, true), still: v.getUint8(9) === 1 };
      case Status.CAPTURE_READY:
        return {
          type: 'captureReady',
          sampleCount: v.getUint32(1, true),
          sampleRateHz: v.getUint32(5, true) / 1000,
          clipped: !!(v.getUint8(9) & 1),
          crc32: v.getUint32(10, true),
          packetCount: v.getUint16(14, true),
          samplesPerPacket: v.getUint8(16),
        };
      case Status.TRANSFER_DONE:
        return { type: 'transferDone', packetsSent: v.getUint16(1, true) };
      case Status.ERROR:
        return { type: 'error', opcode: v.getUint8(1), code: v.getUint8(2) };
    }
  } catch {
    // Too short for its type: fall through and report it as unknown.
  }
  return { type: 'unknown', id };
}

// Encoders for the sensor side. Used by the demo sensor and the tests; they
// also document the byte layout the firmware must produce.

export function encodeInfo(i: SensorInfo): Uint8Array {
  const b = new Uint8Array(11);
  const v = view(b);
  const [maj, min, pat] = i.firmware.split('.').map((n) => parseInt(n, 10) || 0);
  b[0] = Status.INFO; b[1] = i.protocolVersion;
  v.setUint16(2, i.sensorNumber, true);
  b[4] = maj; b[5] = min; b[6] = pat; b[7] = i.fullScaleG;
  v.setUint16(8, i.nominalRateHz, true);
  b[10] = i.batteryPct;
  return b;
}

export function encodeState(s: StateMsg): Uint8Array {
  return Uint8Array.of(Status.STATE, s.state, s.batteryPct, (s.charging ? 1 : 0) | (s.lowBattery ? 2 : 0));
}

export function encodePreviewMsg(p: PreviewMsg): Uint8Array {
  const b = new Uint8Array(6);
  const v = view(b);
  b[0] = Status.PREVIEW;
  v.setUint16(1, Math.min(65535, Math.round(p.gForce * 100)), true);
  v.setUint16(3, Math.min(65535, Math.round(p.rpm)), true);
  b[5] = p.steady ? 1 : 0;
  return b;
}

export function encodeBaseline(m: BaselineMsg): Uint8Array {
  const b = new Uint8Array(10);
  const v = view(b);
  b[0] = Status.BASELINE;
  v.setInt16(1, m.x, true); v.setInt16(3, m.y, true); v.setInt16(5, m.z, true);
  v.setUint16(7, m.noiseCounts, true);
  b[9] = m.still ? 1 : 0;
  return b;
}

export function encodeCaptureReady(m: CaptureReadyMsg): Uint8Array {
  const b = new Uint8Array(17);
  const v = view(b);
  b[0] = Status.CAPTURE_READY;
  v.setUint32(1, m.sampleCount, true);
  v.setUint32(5, Math.round(m.sampleRateHz * 1000), true);
  b[9] = m.clipped ? 1 : 0;
  v.setUint32(10, m.crc32 >>> 0, true);
  v.setUint16(14, m.packetCount, true);
  b[16] = m.samplesPerPacket;
  return b;
}

export const encodeTransferDone = (packetsSent: number) => Uint8Array.of(Status.TRANSFER_DONE, packetsSent & 0xff, (packetsSent >> 8) & 0xff);
export const encodeError = (opcode: number, code: number) => Uint8Array.of(Status.ERROR, opcode, code);

/** One data packet: 2-byte packet number, then samples. */
export function encodeDataPacket(index: number, sampleBytes: Uint8Array): Uint8Array {
  const b = new Uint8Array(2 + sampleBytes.length);
  b[0] = index & 0xff; b[1] = (index >> 8) & 0xff;
  b.set(sampleBytes, 2);
  return b;
}

// ---- CRC-32 (the common IEEE one, as used by zip and Ethernet) ----

let crcTable: Uint32Array | null = null;
export function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// ---- Putting a capture back together ----

/** Collects data packets, in any order, and checks the result against the header. */
export class CaptureAssembler {
  readonly bytes: Uint8Array;
  private received: Uint8Array;
  private count = 0;

  constructor(readonly header: CaptureReadyMsg) {
    this.bytes = new Uint8Array(header.sampleCount * BYTES_PER_SAMPLE);
    this.received = new Uint8Array(header.packetCount);
  }

  /** Returns false when the packet does not fit this capture. */
  add(packet: Uint8Array): boolean {
    if (packet.length < 2) return false;
    const index = packet[0] | (packet[1] << 8);
    const offset = index * this.header.samplesPerPacket * BYTES_PER_SAMPLE;
    const body = packet.subarray(2);
    if (index >= this.header.packetCount || offset + body.length > this.bytes.length) return false;
    this.bytes.set(body, offset);
    if (!this.received[index]) { this.received[index] = 1; this.count++; }
    return true;
  }

  get progress(): number {
    return this.header.packetCount ? this.count / this.header.packetCount : 1;
  }

  /** The first packet not yet received, or -1 when all are in. */
  firstMissing(): number {
    return this.received.indexOf(0);
  }

  isComplete(): boolean {
    return this.count === this.header.packetCount;
  }

  crcOk(): boolean {
    return crc32(this.bytes) === this.header.crc32 >>> 0;
  }

  /** Interleaved x, y, z counts. Bytes are little-endian on the wire. */
  samples(): Int16Array {
    return bytesToSamples(this.bytes);
  }
}

export function bytesToSamples(bytes: Uint8Array): Int16Array {
  const out = new Int16Array(Math.floor(bytes.length / 2));
  const v = view(bytes);
  for (let i = 0; i < out.length; i++) out[i] = v.getInt16(i * 2, true);
  return out;
}

export function samplesToBytes(samples: Int16Array): Uint8Array {
  const b = new Uint8Array(samples.length * 2);
  const v = view(b);
  for (let i = 0; i < samples.length; i++) v.setInt16(i * 2, samples[i], true);
  return b;
}

// ---- base64, which is how the Bluetooth library passes bytes ----

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    out += B64[a >> 2] + B64[((a & 3) << 4) | ((b ?? 0) >> 4)];
    out += i + 1 < bytes.length ? B64[((b & 15) << 2) | ((c ?? 0) >> 6)] : '=';
    out += i + 2 < bytes.length ? B64[c & 63] : '=';
  }
  return out;
}

export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64.indexOf(clean[i]), b = B64.indexOf(clean[i + 1]);
    const c = i + 2 < clean.length ? B64.indexOf(clean[i + 2]) : -1;
    const d = i + 3 < clean.length ? B64.indexOf(clean[i + 3]) : -1;
    out[o++] = (a << 2) | (b >> 4);
    if (c >= 0) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (d >= 0) out[o++] = ((c & 3) << 6) | d;
  }
  return out.subarray(0, o);
}

/** "SB-01" from 1. */
export function sensorName(prefix: string, sensorNumber: number): string {
  return `${prefix}${String(sensorNumber).padStart(2, '0')}`;
}
