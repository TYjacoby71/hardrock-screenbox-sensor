import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { LOCATIONS, LOCATION_NAMES, formatLength, formatLengthNumber, type AxisResult, type LocationKey } from '@/analysis';
import { buildReport } from '@/report/build';
import { orbitSvg, pickGridStep, spectrumSvg, waveSvg } from '@/report/charts';
import { captureToCsv, shareCsv } from '@/report/share';
import { getMachine, getRawCapture, getTest, listReadings, testRules, useStored, useUnits } from '@/storage';
import { Chart } from '@/ui/Chart';
import { Button, Card, Notice, Pair, Screen, Small, s } from '@/ui/components';
import { colors, formatDate } from '@/ui/theme';

export default function DetailScreen() {
  const params = useLocalSearchParams<{ id: string; location: string }>();
  const id = params.id;
  const location = (LOCATIONS.includes(params.location as LocationKey) ? params.location : 'feedLeft') as LocationKey;
  const units = useUnits();
  const data = useStored(async () => {
    const overview = await getTest(id);
    if (!overview) return null;
    const machine = overview.test.machineId ? await getMachine(overview.test.machineId) : null;
    return { test: overview.test, machine, readings: await listReadings(id) };
  }, [id]).data;
  const [error, setError] = useState<string | null>(null);
  const reading = data?.readings[location];
  if (!data || !reading) {
    return <Screen back={{ label: 'Vibration report', href: `/test/${id}/report` }} title={LOCATION_NAMES[location]}>{data !== undefined && <Small>This location has not been measured.</Small>}</Screen>;
  }

  const r = reading.result;
  const rules = testRules(data.test, data.machine);
  const report = buildReport(data.readings, rules.limits, rules.nameplateRpm, units);
  const index = LOCATIONS.indexOf(location);
  const flagged = report.flaggedLocations.has(location);
  const lateralFlag = report.rows.some((row) => row.label.startsWith('Lateral (') && row.flagged[index]);
  const grid = pickGridStep(Math.max(...LOCATIONS.map((k) => data.readings[k]?.result.strokeMm ?? 0)), units);
  const notes = report.evaluation.findings.filter((f) => f.check === 'quality' && f.location === location);

  const stats = [
    { k: 'Stroke', v: formatLength(r.strokeMm, units) },
    { k: 'G-force', v: `${r.gForce.toFixed(2)} g` },
    { k: 'Speed', v: `${r.rpm.toFixed(0)} rpm` },
    { k: 'Frequency', v: `${r.frequencyHz.toFixed(1)} Hz` },
    { k: 'Angle', v: `${r.angleDeg.toFixed(0)}°` },
    { k: 'Lateral', v: formatLength(r.lateralMm, units) },
  ];

  const axisRow = (label: string, a: AxisResult, flag: boolean, last = false) => {
    const style = { fontSize: 13, color: flag ? colors.amber : colors.text, fontWeight: flag ? '700' as const : '400' as const };
    return (
      <View style={[{ flexDirection: 'row', paddingVertical: 8 }, !last && s.rowDivider]}>
        <Text style={[style, { flex: 1.4 }]}>{label}</Text>
        <Text style={[style, { flex: 1, textAlign: 'right' }]}>±{a.peakG.toFixed(2)}</Text>
        <Text style={[style, { flex: 1, textAlign: 'right' }]}>{formatLengthNumber(a.strokeMm, units)}</Text>
      </View>
    );
  };

  const exportRaw = async () => {
    setError(null);
    try {
      const capture = await getRawCapture(id, location);
      if (!capture) throw new Error('The raw capture for this reading is missing.');
      await shareCsv(captureToCsv(capture), `${data.machine?.name ?? 'Quick test'} ${LOCATION_NAMES[location]} ${formatDate(data.test.createdAt)} raw`);
    } catch (e) {
      setError((e as Error).message || 'The raw data could not be exported.');
    }
  };

  return (
    <Screen
      back={{ label: 'Vibration report', href: `/test/${id}/report` }}
      title={LOCATION_NAMES[location]}
      subtitle={`${formatDate(reading.capturedAt)} · ${r.durationS.toFixed(0)}-second capture · ${r.sampleRateHz.toFixed(0)} samples per second`}
    >
      {notes.map((n, i) => <Notice key={i}>{report.findings[report.evaluation.findings.indexOf(n)].text}</Notice>)}
      <Card style={{ paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>
        {stats.map((st) => (
          <View key={st.k} style={{ width: '33.33%', gap: 2 }}>
            <Text style={{ fontSize: 12, color: colors.muted }}>{st.k}</Text>
            <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{st.v}</Text>
          </View>
        ))}
      </Card>

      <Card style={{ paddingVertical: 8, paddingHorizontal: 12 }}>
        <View style={[{ flexDirection: 'row', paddingVertical: 8 }, s.rowDivider]}>
          <Text style={{ flex: 1.4, fontSize: 13, fontWeight: '700', color: colors.text }}>Axis</Text>
          <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', textAlign: 'right', color: colors.text }}>Peak g</Text>
          <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', textAlign: 'right', color: colors.text }}>Stroke {units}</Text>
        </View>
        {axisRow('Along flow (X)', r.x, false)}
        {axisRow('Vertical (Y)', r.y, false)}
        {axisRow('Lateral (Z)', r.z, lateralFlag, true)}
      </Card>

      <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 8 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>Orbit, side view ({units})</Text>
        <Chart aspect={1} xml={orbitSvg(r, { size: 280, grid, flagged, caption: `Grid ${grid.label} · discharge to the right`, label: `Orbit plot: stroke ${formatLength(r.strokeMm, units)} at ${r.angleDeg.toFixed(0)} degrees` })} />
      </Card>

      <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>Frequency spectrum</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>Peak {r.frequencyHz.toFixed(1)} Hz</Text>
        </View>
        <Chart aspect={320 / 120} xml={spectrumSvg(r)} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {['0', '50', '100', '150', '200 Hz'].map((t) => <Text key={t} style={{ fontSize: 12, color: colors.muted }}>{t}</Text>)}
        </View>
      </Card>

      <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 8 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>Movement over time ({units})</Text>
        <Chart aspect={320 / 120} xml={waveSvg(r)} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 }}>
          <Text style={{ fontSize: 12, color: colors.text }}>Orange: along flow</Text>
          <Text style={{ fontSize: 12, color: colors.text }}>Blue: vertical</Text>
          <Text style={{ fontSize: 12, color: colors.text }}>Dashed: lateral</Text>
        </View>
        <Small>{(r.charts.wave.x.length * r.charts.wave.dtS).toFixed(2)} seconds shown.</Small>
      </Card>

      {!!error && <Notice>{error}</Notice>}
      <Pair>
        <Button label="Read again" onPress={() => router.push(`/test/${id}/read?location=${location}`)} />
        <Button label="Export raw data" onPress={exportRaw} />
      </Pair>
      <View />
    </Screen>
  );
}
