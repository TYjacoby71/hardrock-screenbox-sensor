/**
 * What the screens talk to: connect, baseline, live preview, capture.
 * Works the same over Bluetooth and with the demo sensor.
 */
import type { RawCapture } from '../analysis/types';
import type { SensorLink } from './link';
import {
  CaptureAssembler, ERROR_TEXT, PROTOCOL_VERSION,
  encodeCancel, encodeCapture, encodeGetInfo, encodePreview, encodeSend, encodeZero,
  parseStatus, type BaselineMsg, type CaptureReadyMsg, type PreviewMsg, type SensorInfo, type StatusMessage,
} from './protocol';

export class SensorError extends Error {}

export interface Baseline {
  /** Gravity as the sensor read it at rest, in g on its own axes. */
  x: number;
  y: number;
  z: number;
  /** Size of that reading. Close to 1.00 on a healthy sensor. */
  magnitudeG: number;
  takenAt: number;
}

export type CapturePhase = 'capturing' | 'transferring';

export class SensorSession {
  info: SensorInfo | null = null;
  batteryPct: number | null = null;
  private waiters = new Set<(m: StatusMessage) => void>();
  private previewListeners = new Set<(p: PreviewMsg) => void>();
  private batteryListeners = new Set<(pct: number) => void>();
  private assembler: CaptureAssembler | null = null;
  private onPacket: (() => void) | null = null;
  private unsubscribe: Array<() => void> = [];
  private busy = false;

  constructor(readonly link: SensorLink) {
    this.unsubscribe.push(
      link.onStatus((bytes) => this.handleStatus(parseStatus(bytes))),
      link.onData((bytes) => {
        if (this.assembler?.add(bytes)) this.onPacket?.();
      })
    );
  }

  private handleStatus(m: StatusMessage) {
    if (m.type === 'info') { this.info = m; this.setBattery(m.batteryPct); }
    if (m.type === 'state') this.setBattery(m.batteryPct);
    if (m.type === 'preview') this.previewListeners.forEach((l) => l(m));
    this.waiters.forEach((w) => w(m));
  }

  private setBattery(pct: number) {
    if (pct === this.batteryPct) return;
    this.batteryPct = pct;
    this.batteryListeners.forEach((l) => l(pct));
  }

  onBattery(l: (pct: number) => void) { this.batteryListeners.add(l); return () => { this.batteryListeners.delete(l); }; }

  /** Waits for a status message of one type. Rejects on a sensor error or after the timeout. */
  private waitFor<T extends StatusMessage['type']>(type: T, timeoutMs: number, what: string): Promise<Extract<StatusMessage, { type: T }>> {
    return new Promise((resolve, reject) => {
      const done = () => { clearTimeout(timer); this.waiters.delete(waiter); };
      const waiter = (m: StatusMessage) => {
        if (m.type === type) { done(); resolve(m as Extract<StatusMessage, { type: T }>); }
        else if (m.type === 'error') { done(); reject(new SensorError(ERROR_TEXT[m.code] ?? `The sensor reported error ${m.code}.`)); }
      };
      const timer = setTimeout(() => { done(); reject(new SensorError(`The sensor did not answer (${what}). Check it is switched on and in range.`)); }, timeoutMs);
      this.waiters.add(waiter);
    });
  }

  async start(): Promise<SensorInfo> {
    const reply = this.waitFor('info', 5000, 'hello');
    await this.link.write(encodeGetInfo());
    const info = await reply;
    if (info.protocolVersion !== PROTOCOL_VERSION) {
      throw new SensorError(`This sensor speaks message format ${info.protocolVersion} and the app speaks ${PROTOCOL_VERSION}. Update the app or the sensor firmware.`);
    }
    return info;
  }

  /** Gravity reading with the sensor held still. */
  async zero(): Promise<Baseline> {
    const reply = this.waitFor('baseline', 6000, 'baseline');
    await this.link.write(encodeZero());
    const b: BaselineMsg = await reply;
    if (!b.still) throw new SensorError(ERROR_TEXT[5]);
    const gPerCount = (this.info?.fullScaleG ?? 16) / 32768;
    const x = b.x * gPerCount, y = b.y * gPerCount, z = b.z * gPerCount;
    return { x, y, z, magnitudeG: Math.hypot(x, y, z), takenAt: Date.now() };
  }

  /** Live g-force and speed, twice a second, while a listener is attached. */
  onPreview(listener: (p: PreviewMsg) => void): () => void {
    this.previewListeners.add(listener);
    if (this.previewListeners.size === 1) this.link.write(encodePreview(true)).catch(() => {});
    return () => {
      this.previewListeners.delete(listener);
      if (this.previewListeners.size === 0) this.link.write(encodePreview(false)).catch(() => {});
    };
  }

  /** Records for `seconds`, then brings the samples over. */
  async capture(seconds: number, onProgress?: (phase: CapturePhase, fraction: number) => void): Promise<RawCapture> {
    if (this.busy) throw new SensorError('A reading is already in progress.');
    this.busy = true;
    try {
      onProgress?.('capturing', 0);
      const started = Date.now();
      const tick = setInterval(() => onProgress?.('capturing', Math.min(0.99, (Date.now() - started) / (seconds * 1000))), 200);
      let header: CaptureReadyMsg;
      try {
        const ready = this.waitFor('captureReady', seconds * 1000 + 8000, 'reading');
        await this.link.write(encodeCapture(seconds));
        header = await ready;
      } finally {
        clearInterval(tick);
      }
      if (header.sampleCount === 0 || header.packetCount === 0) throw new SensorError('The sensor returned an empty reading. Try again.');

      this.assembler = new CaptureAssembler(header);
      const assembler = this.assembler;
      this.onPacket = () => onProgress?.('transferring', assembler.progress);
      onProgress?.('transferring', 0);
      // Ask for the samples; if any packets went missing, ask again from the first gap.
      for (let attempt = 0; attempt < 4 && !assembler.isComplete(); attempt++) {
        const done = this.waitFor('transferDone', 30000, 'transfer');
        await this.link.write(encodeSend(Math.max(0, assembler.firstMissing())));
        await done;
      }
      if (!assembler.isComplete()) throw new SensorError('Part of the reading did not arrive. Move the phone closer to the sensor and read again.');
      if (!assembler.crcOk()) throw new SensorError('The reading was damaged on the way to the phone. Read again.');
      return {
        sampleRateHz: header.sampleRateHz,
        gPerCount: (this.info?.fullScaleG ?? 16) / 32768,
        samples: assembler.samples(),
        clippedBySensor: header.clipped,
      };
    } catch (e) {
      this.link.write(encodeCancel()).catch(() => {});
      throw e;
    } finally {
      this.assembler = null;
      this.onPacket = null;
      this.busy = false;
    }
  }

  async close(): Promise<void> {
    this.unsubscribe.forEach((u) => u());
    this.previewListeners.clear();
    await this.link.close();
  }
}
