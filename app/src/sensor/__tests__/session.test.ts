import { analyzeCapture } from '../../analysis/analyze';
import { DemoSensor } from '../demoSensor';
import { CaptureAssembler, crc32, encodeCaptureReady, encodeDataPacket, fromBase64, parseStatus, samplesToBytes, toBase64 } from '../protocol';
import { SensorSession } from '../session';

describe('protocol', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('round-trips bytes through base64', () => {
    for (const len of [0, 1, 2, 3, 4, 241, 242]) {
      const bytes = Uint8Array.from({ length: len }, (_, i) => (i * 37 + 11) & 0xff);
      expect(Array.from(fromBase64(toBase64(bytes)))).toEqual(Array.from(bytes));
    }
    expect(toBase64(new TextEncoder().encode('hello'))).toBe('aGVsbG8=');
  });

  it('round-trips the capture header', () => {
    const header = { sampleCount: 8334, sampleRateHz: 833.412, clipped: true, crc32: 0xdeadbeef, packetCount: 209, samplesPerPacket: 40 };
    expect(parseStatus(encodeCaptureReady(header))).toEqual({ type: 'captureReady', ...header });
  });

  it('reports a truncated message as unknown instead of crashing', () => {
    expect(parseStatus(Uint8Array.of(0x14, 1, 2)).type).toBe('unknown');
  });

  it('reassembles packets that arrive out of order and spots a missing one', () => {
    const samples = Int16Array.from({ length: 300 }, (_, i) => i * 7 - 1000);
    const bytes = samplesToBytes(samples);
    const header = { sampleCount: 100, sampleRateHz: 833, clipped: false, crc32: crc32(bytes), packetCount: 3, samplesPerPacket: 40 };
    const a = new CaptureAssembler(header);
    const packet = (i: number) => encodeDataPacket(i, bytes.subarray(i * 240, Math.min(bytes.length, (i + 1) * 240)));
    a.add(packet(2)); a.add(packet(0));
    expect(a.isComplete()).toBe(false);
    expect(a.firstMissing()).toBe(1);
    a.add(packet(1));
    expect(a.isComplete()).toBe(true);
    expect(a.crcOk()).toBe(true);
    expect(Array.from(a.samples())).toEqual(Array.from(samples));
  });
});

describe('sensor session with the demo sensor', () => {
  const open = async (options = {}) => {
    const session = new SensorSession(new DemoSensor({ captureMs: 20, packetGapMs: 0, ...options }));
    await session.start();
    return session;
  };

  it('says hello and reports the battery', async () => {
    const s = await open();
    expect(s.info).toMatchObject({ fullScaleG: 16, nominalRateHz: 833 });
    expect(s.batteryPct).toBe(82);
    await s.close();
  });

  it('takes a baseline that reads 1 g', async () => {
    const s = await open();
    const b = await s.zero();
    expect(b.magnitudeG).toBeCloseTo(1, 2);
    await s.close();
  });

  it('captures, transfers and analyses a reading end to end', async () => {
    const s = await open();
    const phases = new Set<string>();
    const capture = await s.capture(10, (phase) => phases.add(phase));
    expect(phases).toEqual(new Set(['capturing', 'transferring']));
    expect(capture.samples.length / 3).toBeGreaterThan(8300);
    const r = analyzeCapture(capture, { side: 'right' });
    expect(r.quality.notOnSidePlate).toBe(false);
    expect(r.rpm).toBeCloseTo(900, 0);
    expect(r.strokeMm).toBeCloseTo(9, 1);
    await s.close();
  });

  it('asks again when a packet is lost', async () => {
    const s = await open({ dropPacketOnce: 17 });
    const capture = await s.capture(10);
    expect(analyzeCapture(capture).strokeMm).toBeCloseTo(9, 1);
    await s.close();
  });

  it('delivers live preview while someone is listening', async () => {
    const s = await open();
    const seen = await new Promise<number>((resolve) => {
      const stop = s.onPreview((p) => { stop(); resolve(p.rpm); });
    });
    expect(seen).toBe(900);
    await s.close();
  });
});
