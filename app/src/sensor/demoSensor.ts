/**
 * A pretend sensor that speaks the real message format. It lets the whole
 * app be used and tested with no hardware, and it is a working model of what
 * the firmware has to do.
 */
import { synthCapture, type SynthOptions } from '../analysis/synth';
import type { SensorLink } from './link';
import {
  Command, ErrorCode, PROTOCOL_VERSION, SensorState, BYTES_PER_SAMPLE,
  crc32, encodeBaseline, encodeCaptureReady, encodeDataPacket, encodeError, encodeInfo,
  encodePreviewMsg, encodeState, encodeTransferDone, samplesToBytes,
} from './protocol';
import { gFromStrokeMm } from '../analysis/analyze';

type Listener = (bytes: Uint8Array) => void;

export interface DemoOptions {
  /** How long a "10-second" capture really takes. Short keeps demos and tests quick. */
  captureMs?: number;
  packetGapMs?: number;
  samplesPerPacket?: number;
  /** Drop this packet once, to exercise the resend path. */
  dropPacketOnce?: number;
}

export class DemoSensor implements SensorLink {
  readonly name = 'SB-00 (demo)';
  readonly isDemo = true;
  private statusListeners = new Set<Listener>();
  private dataListeners = new Set<Listener>();
  private disconnectListeners = new Set<() => void>();
  private state: number = SensorState.IDLE;
  private previewTimer: ReturnType<typeof setInterval> | null = null;
  private captureBytes: Uint8Array | null = null;
  private dropped = false;
  private closed = false;
  private battery = 82;
  private sendToken = 0;
  /** The motion the next capture will contain. The app sets this per location in demo mode. */
  motion: SynthOptions = { hz: 15, strokeMm: 9, angleDeg: 45, lateralMm: 0.6, noiseG: 0.03 };
  /** True for a location where the real sensor would sit upside down. */
  upsideDown = false;

  constructor(private options: DemoOptions = {}) {}

  onStatus(l: Listener) { this.statusListeners.add(l); return () => { this.statusListeners.delete(l); }; }
  onData(l: Listener) { this.dataListeners.add(l); return () => { this.dataListeners.delete(l); }; }
  onDisconnect(l: () => void) { this.disconnectListeners.add(l); return () => { this.disconnectListeners.delete(l); }; }

  private status(b: Uint8Array) { if (!this.closed) this.statusListeners.forEach((l) => l(b)); }
  private sendState() { this.status(encodeState({ state: this.state, batteryPct: this.battery, charging: false, lowBattery: false })); }
  private wait(ms: number) { return new Promise<void>((r) => setTimeout(r, ms)); }

  async write(command: Uint8Array): Promise<void> {
    if (this.closed) throw new Error('Sensor is disconnected');
    const op = command[0];
    // Replies are sent a moment later, as a real sensor's would be.
    setTimeout(() => { void this.handle(op, command); }, 5);
  }

  private async handle(op: number, command: Uint8Array) {
    switch (op) {
      case Command.GET_INFO:
        this.status(encodeInfo({ protocolVersion: PROTOCOL_VERSION, sensorNumber: 0, firmware: '0.0.0', fullScaleG: 16, nominalRateHz: 833, batteryPct: this.battery }));
        this.sendState();
        return;
      case Command.PREVIEW:
        if (this.previewTimer) clearInterval(this.previewTimer);
        this.previewTimer = null;
        if (command[1]) {
          this.previewTimer = setInterval(() => {
            if (this.state !== SensorState.IDLE && this.state !== SensorState.READY) return;
            const jitter = 1 + (Math.random() - 0.5) * 0.02;
            this.status(encodePreviewMsg({ gForce: gFromStrokeMm(this.motion.strokeMm, this.motion.hz) * jitter, rpm: this.motion.hz * 60, steady: true }));
          }, 500);
        }
        return;
      case Command.ZERO:
        if (this.state === SensorState.CAPTURING || this.state === SensorState.SENDING) return this.status(encodeError(op, ErrorCode.BUSY));
        this.state = SensorState.ZEROING; this.sendState();
        await this.wait(Math.min(1000, this.options.captureMs ?? 1000));
        this.state = SensorState.IDLE;
        // Held still and upright: 1 g on Y, which is 2048 counts on the 16 g range.
        this.status(encodeBaseline({ x: 12, y: 2048, z: -9, noiseCounts: 4, still: true }));
        this.sendState();
        return;
      case Command.CAPTURE: {
        if (this.state === SensorState.CAPTURING || this.state === SensorState.SENDING) return this.status(encodeError(op, ErrorCode.BUSY));
        const seconds = command[1] || 10;
        this.state = SensorState.CAPTURING; this.sendState();
        const token = ++this.sendToken;
        await this.wait(this.options.captureMs ?? 3000);
        if (token !== this.sendToken || this.closed) return;
        const capture = synthCapture({ ...this.motion, durationS: seconds, sampleRateHz: 833.4, seed: Math.floor(Math.random() * 1e9) });
        if (this.upsideDown) for (let i = 0; i < capture.samples.length; i++) if (i % 3 !== 0) capture.samples[i] = -capture.samples[i];
        this.captureBytes = samplesToBytes(capture.samples);
        const perPacket = this.options.samplesPerPacket ?? 40;
        const sampleCount = capture.samples.length / 3;
        let clipped = false;
        for (let i = 0; i < capture.samples.length; i++) if (Math.abs(capture.samples[i]) >= 32760) { clipped = true; break; }
        this.state = SensorState.READY;
        this.status(encodeCaptureReady({ sampleCount, sampleRateHz: capture.sampleRateHz, clipped, crc32: crc32(this.captureBytes), packetCount: Math.ceil(sampleCount / perPacket), samplesPerPacket: perPacket }));
        this.sendState();
        return;
      }
      case Command.SEND: {
        if (!this.captureBytes) return this.status(encodeError(op, ErrorCode.NO_CAPTURE));
        const from = command.length >= 3 ? command[1] | (command[2] << 8) : 0;
        const perPacket = this.options.samplesPerPacket ?? 40;
        const chunk = perPacket * BYTES_PER_SAMPLE;
        const total = Math.ceil(this.captureBytes.length / chunk);
        const token = ++this.sendToken;
        this.state = SensorState.SENDING; this.sendState();
        let sent = 0;
        for (let p = from; p < total; p++) {
          if (token !== this.sendToken || this.closed) return;
          if (p === this.options.dropPacketOnce && !this.dropped) { this.dropped = true; continue; }
          const packet = encodeDataPacket(p, this.captureBytes.subarray(p * chunk, Math.min(this.captureBytes.length, (p + 1) * chunk)));
          this.dataListeners.forEach((l) => l(packet));
          sent++;
          if (p % 8 === 7) await this.wait(this.options.packetGapMs ?? 4);
        }
        this.state = SensorState.READY;
        this.status(encodeTransferDone(sent));
        this.sendState();
        return;
      }
      case Command.CANCEL:
        this.sendToken++;
        this.state = SensorState.IDLE; this.sendState();
        return;
      default:
        this.status(encodeError(op, ErrorCode.BAD_ARGUMENT));
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    if (this.previewTimer) clearInterval(this.previewTimer);
    this.disconnectListeners.forEach((l) => l());
  }
}
