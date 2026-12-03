import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { DEFAULT_LIMITS, LOCATIONS, LOCATION_NAMES, LOCATION_SHORT, formatLength, type LocationKey } from '@/analysis';
import { buildReport, changeSince, cornersOf } from '@/report/build';
import { orbitSvg, pickGridStep } from '@/report/charts';
import { buildReportHtml } from '@/report/pdf';
import { exportPdf, sendPdf } from '@/report/share';
import { LOAD_LABELS, getAreaPath, getMachine, getPreviousTest, getTest, listReadings, pathText, setUnits, useStored, useUnits } from '@/storage';
import { Chart } from '@/ui/Chart';
import { Button, Card, Notice, Screen, SectionTitle, Small, s } from '@/ui/components';
import { machineTypeSentence } from '@/ui/machineText';
import { colors, formatDate } from '@/ui/theme';

export default function ReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const units = useUnits();
  const data = useStored(async () => {
    const overview = await getTest(id);
    if (!overview) return null;
    const machine = overview.test.machineId ? await getMachine(overview.test.machineId) : null;
    const path = machine ? await getAreaPath(machine.areaId) : null;
    const readings = await listReadings(id);
    const previous = await getPreviousTest(overview.test);
    return { test: overview.test, machine, path, readings, previous };
  }, [id]).data;
  const [working, setWorking] = useState<'export' | 'send' | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!data) return <Screen back={{ label: 'Back', href: '/' }} title="Vibration report">{data === null && <Small>This test is no longer on this device.</Small>}</Screen>;

  const { test, machine, path, readings, previous } = data;
  const report = buildReport(readings, machine?.limits ?? DEFAULT_LIMITS, machine?.nameplateRpm ?? null, units);
  const change = previous ? changeSince(cornersOf(readings), previous.corners, previous.test.createdAt, units) : null;
  const measured = LOCATIONS.filter((k) => readings[k]);
  const grid = pickGridStep(Math.max(0, ...measured.map((k) => readings[k]!.result.strokeMm)), units);
  const demo = measured.some((k) => readings[k]!.sensorName.includes('demo'));
  const clear = report.findings.length === 0;

  const run = async (kind: 'export' | 'send') => {
    setWorking(kind); setError(null);
    try {
      const html = buildReportHtml({ test, machine, path, readings, report, change, units });
      if (kind === 'export') await exportPdf(html);
      else await sendPdf(html, `${machine?.name ?? 'Quick test'} ${formatDate(test.createdAt)}`);
    } catch (e) {
      setError((e as Error).message || 'The PDF could not be made.');
    }
    setWorking(null);
  };

  const plot = (k: LocationKey) => {
    const r = readings[k];
    const flagged = report.flaggedLocations.has(k);
    if (!r) {
      return (
        <Pressable key={k} onPress={() => router.push(`/test/${id}/read?location=${k}`)} accessibilityRole="button" style={[s.card, { flex: 1, padding: 10, gap: 6, borderStyle: 'dashed', borderColor: colors.muted }]}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>{LOCATION_NAMES[k]}</Text>
          <Small>Not measured. Tap to read.</Small>
        </Pressable>
      );
    }
    return (
      <Pressable key={k} onPress={() => router.push(`/test/${id}/detail?location=${k}`)} accessibilityRole="link" accessibilityLabel={`${LOCATION_NAMES[k]} detail`}
        style={[s.card, { flex: 1, padding: 10, gap: 6 }, flagged && { borderColor: colors.amber }]}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>{LOCATION_NAMES[k]}</Text>
        <Chart aspect={1} xml={orbitSvg(r.result, { grid, flagged, label: `${LOCATION_NAMES[k]} orbit, stroke ${formatLength(r.result.strokeMm, units)} at ${r.result.angleDeg.toFixed(0)} degrees` })} />
        <Text style={{ fontSize: 13, fontWeight: '600', color: flagged ? colors.amber : colors.text }}>{formatLength(r.result.strokeMm, units)} · {r.result.gForce.toFixed(2)} g</Text>
        <Text style={{ fontSize: 12, color: colors.muted }}>{r.result.rpm.toFixed(0)} rpm · lateral {formatLength(r.result.lateralMm, units)}</Text>
      </Pressable>
    );
  };

  const headerLine = [formatDate(test.createdAt), LOAD_LABELS[test.loadCondition], path ? pathText(path) : 'Quick test, not filed', machine ? machineTypeSentence(machine) : null].filter(Boolean).join(' · ');

  return (
    <Screen
      back={{ label: machine?.name ?? 'Test', href: (machine ? `/machine/${machine.id}` : `/test/${id}`) as never }}
      title="Vibration report"
      subtitle={headerLine}
      headerBelow={
        <View style={{ marginTop: 6, flexDirection: 'row', gap: 8 }}>
          <View style={s.flex}><Button kind="primary" compact label={working === 'export' ? 'Working…' : 'Export PDF'} disabled={!!working} onPress={() => run('export')} /></View>
          <View style={s.flex}><Button compact label={working === 'send' ? 'Working…' : 'Send'} disabled={!!working} onPress={() => run('send')} /></View>
          <View style={s.flex}><Button compact label={`Units: ${units}`} onPress={() => setUnits(units === 'mm' ? 'in' : 'mm')} /></View>
        </View>
      }
    >
      {!!error && <Notice>{error}</Notice>}
      {demo && <Notice>Demo data: these readings came from the demo sensor, not a real machine.</Notice>}
      <View style={{ paddingVertical: 14, paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, gap: 8, backgroundColor: clear ? '#EAF6EE' : colors.amberBg, borderColor: clear ? colors.green : colors.amber }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: clear ? '#14532D' : colors.amberText }}>{report.summary}</Text>
        {clear && <Text style={{ fontSize: 13, lineHeight: 19, color: '#14532D' }}>{measured.length === 4 ? 'All four locations are within the limits set on this machine.' : `${measured.length} of 4 locations measured. Those measured are within the limits.`}</Text>}
        {report.findings.map((f, i) => (
          <Text key={i} style={{ fontSize: 13, lineHeight: 19, color: colors.amberText }}>
            <Text style={{ fontWeight: '700' }}>{f.severity === 'warning' ? 'Warning. ' : 'Caution. '}</Text>{f.text}
          </Text>
        ))}
        {!!report.advice && <Text style={{ fontSize: 13, lineHeight: 19, color: colors.amberText }}>{report.advice}</Text>}
      </View>
      {measured.length < 4 && <Button label={`${measured.length} of 4 locations measured: continue the test`} onPress={() => router.push(`/test/${id}`)} />}

      <SectionTitle>Orbit at each location</SectionTitle>
      <Text style={{ fontSize: 13, fontWeight: '600', textAlign: 'center', color: colors.text }}>Discharge end</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>{plot('dischargeLeft')}{plot('dischargeRight')}</View>
      <View style={{ flexDirection: 'row', gap: 10 }}>{plot('feedLeft')}{plot('feedRight')}</View>
      <Text style={{ fontSize: 13, fontWeight: '600', textAlign: 'center', color: colors.text }}>Feed end · grid squares are {grid.label} · tap a plot for detail</Text>

      <SectionTitle>All measurements</SectionTitle>
      <Card style={{ paddingVertical: 8, paddingHorizontal: 12 }}>
        <View style={[{ flexDirection: 'row', paddingVertical: 8 }, s.rowDivider]}>
          <Text style={{ flex: 1.5, fontSize: 12, fontWeight: '700', color: colors.text }}>Measure</Text>
          {LOCATIONS.map((k) => <Text key={k} style={{ flex: 1, fontSize: 12, fontWeight: '700', textAlign: 'right', color: colors.text }}>{LOCATION_SHORT[k]}</Text>)}
        </View>
        {report.rows.map((row, i) => (
          <View key={row.label} style={[{ flexDirection: 'row', paddingVertical: 8 }, i < report.rows.length - 1 && s.rowDivider]}>
            <Text style={{ flex: 1.5, fontSize: 12, color: colors.text }}>{row.label}</Text>
            {row.cells.map((c, j) => (
              <Text key={j} style={{ flex: 1, fontSize: 12, textAlign: 'right', color: row.flagged[j] && c ? colors.amber : colors.text, fontWeight: row.flagged[j] && c ? '700' : '400' }}>{c || '—'}</Text>
            ))}
          </View>
        ))}
      </Card>

      {change && (
        <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 6 }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>{change.title}</Text>
          <Small>{change.text}</Small>
        </Card>
      )}
      <Text style={{ fontSize: 12, lineHeight: 17, color: colors.muted }}>
        Left and right are called standing at the feed end, looking downstream with the flow. A PDF keeps the units showing when it was exported. {machine ? 'Limits are those set on the machine; until replaced they are starting defaults.' : 'This test is not filed under a machine, so the starting default limits are used.'}
      </Text>
      <View />
    </Screen>
  );
}
