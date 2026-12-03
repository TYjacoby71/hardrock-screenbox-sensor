import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import {
  DEFAULT_LIMITS, LOCATIONS, LOCATION_NAMES, analyzeCapture, describeFinding, evaluate, formatLength, sideOf,
  type LocationKey, type RawCapture, type ReadingResult,
} from '@/analysis';
import type { PreviewMsg } from '@/sensor/protocol';
import { getSensorSession, getSensorSnapshot, prepareDemoReading, takeBaseline, useSensor } from '@/sensor/store';
import { getMachine, getTest, saveReading, summarize, useStored, useUnits } from '@/storage';
import { Button, Card, Notice, Pair, Screen, Small, goUp, s } from '@/ui/components';
import { colors } from '@/ui/theme';

const CAPTURE_SECONDS = 10;

type Phase = { name: 'idle' } | { name: 'capturing' | 'transferring'; fraction: number } | { name: 'analysing' }
  | { name: 'done'; capture: RawCapture; result: ReadingResult } | { name: 'error'; message: string };

export default function ReadingScreen() {
  const params = useLocalSearchParams<{ id: string; location: string }>();
  const id = params.id;
  const location = (LOCATIONS.includes(params.location as LocationKey) ? params.location : 'feedLeft') as LocationKey;
  const units = useUnits();
  const sensor = useSensor();
  const overview = useStored(() => getTest(id), [id]).data;
  const machine = useStored(async () => { const t = await getTest(id); return t?.test.machineId ? getMachine(t.test.machineId) : null; }, [id]).data;
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [preview, setPreview] = useState<PreviewMsg | null>(null);
  const [zeroing, setZeroing] = useState(false);
  const [zeroError, setZeroError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const connected = sensor.status === 'connected';
  const limits = machine?.limits ?? DEFAULT_LIMITS;
  const existing = overview?.corners[location];
  const index = LOCATIONS.indexOf(location) + 1;
  const end = location.startsWith('feed') ? 'feed' : 'discharge';
  const side = sideOf(location);

  // Live preview while waiting to start.
  useEffect(() => {
    if (!connected || phase.name !== 'idle') return;
    prepareDemoReading(location, machine?.nameplateRpm ?? null, machine?.nameplateStrokeMm ?? null);
    const session = getSensorSession();
    if (!session) return;
    const stop = session.onPreview(setPreview);
    return () => { stop(); setPreview(null); };
  }, [connected, phase.name, location, machine?.nameplateRpm, machine?.nameplateStrokeMm]);

  const baseline = async () => {
    setZeroing(true); setZeroError(null);
    try { await takeBaseline(); } catch (e) { setZeroError((e as Error).message); }
    if (alive.current) setZeroing(false);
  };

  const start = async () => {
    const session = getSensorSession();
    if (!session) return;
    try {
      prepareDemoReading(location, machine?.nameplateRpm ?? null, machine?.nameplateStrokeMm ?? null);
      setPhase({ name: 'capturing', fraction: 0 });
      const capture = await session.capture(CAPTURE_SECONDS, (name, fraction) => { if (alive.current) setPhase({ name, fraction }); });
      if (!alive.current) return;
      setPhase({ name: 'analysing' });
      // Let the screen show "Working out the numbers" before the math starts.
      await new Promise((r) => setTimeout(r, 30));
      const result = analyzeCapture(capture, { side });
      if (alive.current) setPhase({ name: 'done', capture, result });
    } catch (e) {
      if (alive.current) setPhase({ name: 'error', message: (e as Error).message || 'The reading failed. Try again.' });
    }
  };

  const keep = async () => {
    if (phase.name !== 'done') return;
    const snap = getSensorSnapshot();
    await saveReading({ testId: id, location, capture: phase.capture, result: phase.result, sensorName: snap.name ?? '', firmware: snap.firmware ?? '', baseline: snap.baseline });
    const doneAfter = new Set([...LOCATIONS.filter((k) => overview?.corners[k]), location]);
    if (doneAfter.size === 4) router.replace(`/test/${id}/report`);
    else goUp(`/test/${id}`);
  };

  const result = phase.name === 'done' ? phase.result : null;
  const notes = result
    ? evaluate({ [location]: summarize(result) }, limits).findings.filter((f) => f.check === 'quality' || f.check === 'lateral').map((f) => describeFinding(f, units))
    : [];
  const lateralHigh = !!result && (result.lateralMm > limits.lateralWarningMm || result.lateralPctOfStroke > limits.lateralWarningPctOfStroke);
  const busy = phase.name === 'capturing' || phase.name === 'transferring' || phase.name === 'analysing';

  const stepLabel = (text: string, color: string) => <Text style={{ fontSize: 13, fontWeight: '600', color }}>{text}</Text>;
  const stepTitle = (text: string) => <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{text}</Text>;
  const stat = (k: string, v: string, flagged = false) => (
    <View style={{ width: '50%', marginBottom: 12 }}>
      <Text style={{ fontSize: 12, color: colors.muted }}>{k}</Text>
      <Text style={{ fontSize: 20, fontWeight: '700', color: flagged ? colors.amber : colors.text }}>{v}</Text>
    </View>
  );

  return (
    <Screen
      back={{ label: 'Test', href: `/test/${id}` }}
      title={LOCATION_NAMES[location]}
      subtitle={`Location ${index} of 4 · ${connected ? `Sensor ${sensor.name} connected` : 'No sensor connected'}`}
    >
      {!connected && (
        <Card style={{ padding: 16, gap: 12 }}>
          {stepTitle('Connect the sensor first')}
          <Small>Switch the sensor on, then connect to it. The app comes back here when it is connected.</Small>
          <Button kind="primary" label="Connect sensor" onPress={() => router.push('/sensor')} />
        </Card>
      )}

      {connected && (
        <>
          <Card style={{ paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={[s.flex, { gap: 3 }]}>
              {sensor.baseline ? stepLabel('Step 1 · Done', colors.green) : stepLabel('Step 1', colors.blue)}
              {stepTitle('Baseline')}
              <Small>{sensor.baseline
                ? `Sensor zeroed while held still, off the machine. It read ${sensor.baseline.magnitudeG.toFixed(2)} g at rest.`
                : 'Hold the sensor still, off the machine, and tap Zero. Done once per visit.'}</Small>
            </View>
            <Button kind="small" label={zeroing ? 'Zeroing…' : sensor.baseline ? 'Redo' : 'Zero'} disabled={zeroing || busy} onPress={baseline} />
          </Card>
          {!!zeroError && <Notice>{zeroError}</Notice>}
          {!!sensor.baseline && Math.abs(sensor.baseline.magnitudeG - 1) > 0.05 && (
            <Notice>A sensor at rest should read 1.00 g. This one read {sensor.baseline.magnitudeG.toFixed(2)} g. Redo the baseline holding it still; if it repeats, the sensor needs checking.</Notice>
          )}

          <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 6 }}>
            {stepLabel('Step 2', colors.blue)}
            {stepTitle('Place sensor on machine')}
            <Small>Magnets flat on the side plate at the {end} {side} corner. FLOW arrow points to the discharge end. No rocking.</Small>
            {(phase.name === 'idle' || phase.name === 'error') && (
              <View style={{ marginTop: 4, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: colors.bg, borderRadius: 8, flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 13, color: colors.text }}>Live preview</Text>
                <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>
                  {preview ? `${preview.gForce.toFixed(1)} g · ${preview.rpm.toFixed(0)} rpm · ${preview.steady ? 'steady' : 'settling'}` : 'Waiting for sensor…'}
                </Text>
              </View>
            )}
          </Card>

          {(phase.name === 'idle' || phase.name === 'error') && (
            <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
              {stepLabel('Step 3', colors.blue)}
              {stepTitle('Start when the sensor is in place')}
              {phase.name === 'error' && <Notice>{phase.message}</Notice>}
              {!!existing && <Small>This location already has a reading ({formatLength(existing.strokeMm, units)}). A new reading replaces it only if you keep it.</Small>}
              <Button kind="primary" tall label={`Start ${CAPTURE_SECONDS}-second reading`} disabled={!sensor.baseline} onPress={start} />
              {!sensor.baseline && <Small>Do the baseline in step 1 first.</Small>}
            </Card>
          )}

          {busy && (
            <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
              {stepLabel('Step 3', colors.blue)}
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <ActivityIndicator color={colors.blue} />
                {stepTitle(phase.name === 'capturing' ? 'Reading… keep clear of the sensor' : phase.name === 'transferring' ? 'Bringing the reading to the phone' : 'Working out the numbers')}
              </View>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.bg, overflow: 'hidden' }} accessibilityRole="progressbar">
                <View style={{ height: 8, backgroundColor: colors.blue, width: `${Math.round(('fraction' in phase ? phase.fraction : 1) * 100)}%` }} />
              </View>
            </Card>
          )}

          {result && (
            <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 12 }}>
              {stepLabel('Step 3 · Reading captured', colors.green)}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: -12 }}>
                {stat('Stroke', formatLength(result.strokeMm, units))}
                {stat('G-force', `${result.gForce.toFixed(1)} g`)}
                {stat('Speed', `${result.rpm.toFixed(0)} rpm`)}
                {stat('Lateral', formatLength(result.lateralMm, units), lateralHigh)}
              </View>
              {notes.map((n) => <Notice key={n}>{n}</Notice>)}
              {notes.length > 0 && <Small>Check the sensor is seated flat and read again, or keep this reading.</Small>}
              <Pair>
                <Button label="Read again" onPress={() => setPhase({ name: 'idle' })} />
                <Button kind="primary" label="Keep reading" onPress={keep} />
              </Pair>
            </Card>
          )}
        </>
      )}
      {!!existing && phase.name === 'idle' && !connected && <Small>This location has a saved reading. Connect the sensor to read it again.</Small>}
      <Small center>Stand clear of moving parts. Clip the tether before placing the sensor.</Small>
      <View />
    </Screen>
  );
}
