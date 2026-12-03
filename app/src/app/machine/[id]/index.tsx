import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { LOCATIONS, LOCATION_NAMES, LOCATION_SHORT, evaluate, formatLength, summaryLine, type LocationKey } from '@/analysis';
import { currentPosition, formatPoint, openInMaps } from '@/location';
import { statusColor } from '@/report/build';
import { trendSvg } from '@/report/charts';
import {
  DRIVE_SHORT, LOAD_LABELS, MOTION_LABELS, MOUNTING_SHORT, SCREENING_LABELS, addTest, deleteMachine, duplicateMachine, getAreaPath,
  getMachine, getTrend, listTests, pathText, replaceBox, setMachineLocation, testRules, useStored, useUnits,
} from '@/storage';
import { Chart } from '@/ui/Chart';
import { Button, Card, Confirm, Menu, Pair, Screen, SectionTitle, Small, openMachineSetup, s } from '@/ui/components';
import { colors, formatDate, formatShortDate } from '@/ui/theme';

export default function MachineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const units = useUnits();
  const machine = useStored(() => getMachine(id), [id]).data;
  const path = useStored(async () => { const m = await getMachine(id); return m ? getAreaPath(m.areaId) : null; }, [id]).data;
  const tests = useStored(() => listTests(id), [id]).data;
  const trend = useStored(() => getTrend(id), [id]).data;
  const [dialog, setDialog] = useState<'menu' | 'replace' | 'delete' | null>(null);
  const [trendAt, setTrendAt] = useState<LocationKey | null>(null);
  const [locating, setLocating] = useState<'idle' | 'busy' | 'failed'>('idle');
  const close = () => setDialog(null);
  if (!machine) return <Screen back={{ label: 'Back', href: '/' }} title="">{machine === null && <Small>This machine is no longer on this device.</Small>}</Screen>;

  const specs: { k: string; v: string }[] = [
    { k: 'Drive type', v: machine.driveType ? DRIVE_SHORT[machine.driveType] : '—' },
    { k: 'Motion', v: machine.motion ? MOTION_LABELS[machine.motion] : '—' },
    { k: 'Mounting', v: machine.mounting ? MOUNTING_SHORT[machine.mounting] : '—' },
    { k: 'Decks', v: machine.decks ? String(machine.decks) : '—' },
    { k: 'Nameplate speed', v: machine.nameplateRpm ? `${machine.nameplateRpm} rpm` : '—' },
    { k: 'Nameplate stroke', v: machine.nameplateStrokeMm ? formatLength(machine.nameplateStrokeMm, units) : '—' },
    { k: 'Screening', v: machine.screening ? SCREENING_LABELS[machine.screening] : '—' },
    // The loads are advanced data: shown only once someone has filled them in.
    ...(machine.staticLoad ? [{ k: 'Static load', v: machine.staticLoad }] : []),
    ...(machine.dynamicLoad ? [{ k: 'Dynamic load', v: machine.dynamicLoad }] : []),
  ];

  // Trend: default to the location whose stroke has moved the most.
  const spread = (k: LocationKey) => {
    const v = (trend?.[k] ?? []).map((p) => p.strokeMm);
    return v.length > 1 ? Math.max(...v) - Math.min(...v) : -1;
  };
  const trendKey = trendAt ?? LOCATIONS.reduce((a, b) => (spread(b) > spread(a) ? b : a), LOCATIONS[0]);
  const points = trend?.[trendKey] ?? [];
  const rulesFor = (t: NonNullable<typeof tests>[number]) => testRules(t.test, machine);
  const latestEval = tests && tests[0] ? evaluate(tests[0].corners, rulesFor(tests[0]).limits, rulesFor(tests[0]).nameplateRpm) : null;
  const latestFlagged = !!latestEval?.findings.some((f) => (f.check === 'stroke' || f.check === 'lateral') && f.location === trendKey);

  const setHere = async () => {
    setLocating('busy');
    const here = await currentPosition();
    if (here) await setMachineLocation(id, here);
    setLocating(here ? 'idle' : 'failed');
  };

  const startTest = async () => router.push(`/test/${await addTest(id, `${formatShortDate(Date.now())} routine check`)}`);

  return (
    <Screen
      back={{ label: path?.area.name ?? 'Area', href: `/area/${machine.areaId}` }}
      title={machine.name}
      subtitle={path ? pathText(path) : undefined}
      headerRight={<Button kind="small" label="More" onPress={() => setDialog('menu')} />}
    >
      {!!machine.archivedAt && <Small>This box was replaced on {formatDate(machine.archivedAt)}. Its record and reports are kept here.</Small>}
      <Card style={{ padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        {machine.photoUri ? (
          <Image source={{ uri: machine.photoUri }} style={{ width: 72, height: 72, borderRadius: 8 }} accessibilityLabel="Nameplate photo" />
        ) : (
          <Pressable onPress={() => router.push(`/machine/${id}/setup`)} accessibilityRole="button" accessibilityLabel="Add nameplate photo"
            style={{ width: 72, height: 72, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.muted, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 12, color: colors.muted, textAlign: 'center' }}>Nameplate photo</Text>
          </Pressable>
        )}
        <View style={[s.flex, { gap: 3 }]}>
          <Small>Serial number</Small>
          <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>{machine.serial || 'Not entered'}</Text>
          <Small>{[machine.make, machine.model].filter(Boolean).join(' · ') || 'Make and model not entered'}</Small>
        </View>
      </Card>

      <Card style={{ paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>
        {specs.map((sp) => (
          <View key={sp.k} style={{ width: '50%', gap: 2 }}>
            <Text style={{ fontSize: 12, color: colors.muted }}>{sp.k}</Text>
            <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{sp.v}</Text>
          </View>
        ))}
      </Card>

      <Pair>
        <Button label="Edit setup" onPress={() => router.push(`/machine/${id}/setup`)} />
        <Button label="Duplicate" onPress={async () => openMachineSetup(await duplicateMachine(id))} />
      </Pair>
      {!machine.archivedAt && <Button kind="primary" tall label="Start new test" onPress={startTest} />}

      {points.length > 0 && (
        <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>{LOCATION_NAMES[trendKey]} stroke over time</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>{units}</Text>
          </View>
          <Chart aspect={320 / 90} xml={trendSvg(points.map((p, i) => ({ label: formatShortDate(p.at), valueMm: p.strokeMm, flagged: latestFlagged && i === points.length - 1 })), units)} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 12, color: colors.muted }}>{formatShortDate(points[0].at)}</Text>
            {points.length > 1 && <Text style={{ fontSize: 12, color: colors.muted }}>{formatShortDate(points[points.length - 1].at)}</Text>}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {LOCATIONS.map((k) => (
              <Pressable key={k} onPress={() => setTrendAt(k)} accessibilityRole="button" accessibilityState={{ selected: k === trendKey }} accessibilityLabel={`Show ${LOCATION_NAMES[k]} trend`}
                style={{ flex: 1, minHeight: 44, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center', borderColor: k === trendKey ? colors.blue : colors.inputBorder, backgroundColor: k === trendKey ? colors.blueTint : colors.card }}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: k === trendKey ? colors.blue : colors.text }}>{LOCATION_SHORT[k]}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      )}

      <SectionTitle>Location</SectionTitle>
      <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
        {machine.location ? (
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{formatPoint(machine.location)}</Text>
            <Small>
              {machine.location.source === 'manual' ? 'Set by hand' : 'From the phone during the last test'}
              {machine.location.accuracyM != null ? ` · within about ${Math.max(1, Math.round(machine.location.accuracyM))} m` : ''}
            </Small>
          </View>
        ) : (
          <Small>Not recorded yet. It is saved from the phone's location when a reading is taken, if location is allowed.</Small>
        )}
        {machine.location ? (
          <>
            <Button label="Open in Maps" onPress={() => openInMaps(machine.location!, machine.name)} />
            <Pair>
              <Button label={locating === 'busy' ? 'Finding…' : 'Set to here'} disabled={locating === 'busy'} onPress={setHere} />
              <Button label="Clear" onPress={() => setMachineLocation(id, null)} />
            </Pair>
          </>
        ) : (
          <Button label={locating === 'busy' ? 'Finding…' : 'Set to where I am standing'} disabled={locating === 'busy'} onPress={setHere} />
        )}
        {locating === 'failed' && <Small>Could not get the phone's location. Check that location is allowed for this app in the phone's settings.</Small>}
      </Card>

      <SectionTitle>Report history</SectionTitle>
      {tests && tests.length === 0 && <Small>No tests yet. Start a new test to take the four readings.</Small>}
      {(tests ?? []).length > 0 && (
        <Card>
          {tests!.map((t, i) => {
            const done = LOCATIONS.filter((k) => t.corners[k]).length;
            const e = evaluate(t.corners, rulesFor(t).limits, rulesFor(t).nameplateRpm);
            return (
              <Pressable key={t.test.id} onPress={() => router.push(done ? `/test/${t.test.id}/report` : `/test/${t.test.id}`)} accessibilityRole="link"
                style={[{ minHeight: 60, paddingVertical: 10, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }, i < tests!.length - 1 && s.rowDivider]}>
                <View style={[s.flex, { gap: 2 }]}>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{formatDate(t.test.createdAt)}</Text>
                  <Small>{LOAD_LABELS[t.test.loadCondition]} · {done} of 4 locations</Small>
                </View>
                <Text style={{ fontSize: 13, fontWeight: '600', color: done ? statusColor(e) : colors.muted }}>{done ? summaryLine(e) : 'Not started'}</Text>
              </Pressable>
            );
          })}
        </Card>
      )}
      <View />

      <Menu visible={dialog === 'menu'} title={machine.name} onClose={close} items={[
        ...(machine.archivedAt ? [] : [{ label: 'Box replaced: start a clean record', onPress: () => setDialog('replace') }]),
        { label: 'Delete machine', danger: true, onPress: () => setDialog('delete') },
      ]} />
      <Confirm visible={dialog === 'replace'} title="Box replaced?" confirmLabel="Start clean record"
        message="The old box keeps its serial number, photo and reports and moves to Replaced boxes. A clean record with the same setup takes its place, ready for the new serial number."
        onClose={close} onConfirm={async () => { const fresh = await replaceBox(id); router.replace(`/machine/${fresh}`); router.push(`/machine/${fresh}/setup`); }} />
      <Confirm visible={dialog === 'delete'} title="Delete this machine?" confirmLabel="Delete"
        message={`${machine.name} and all its reports will be removed from this device. This cannot be undone.`}
        onClose={close} onConfirm={async () => { const areaId = machine.areaId; await deleteMachine(id); router.replace(`/area/${areaId}`); }} />
    </Screen>
  );
}
