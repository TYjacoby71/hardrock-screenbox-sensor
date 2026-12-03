import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { LOCATIONS, LOCATION_NAMES, formatLength, type LocationKey } from '@/analysis';
import { sensorLine, useSensor } from '@/sensor/store';
import { LOAD_LABELS, deleteTest, getMachine, getTest, listAllMachines, updateTest, useStored, useUnits, type LoadCondition } from '@/storage';
import { Button, Card, Confirm, Field, Info, Menu, Pair, Screen, SectionTitle, Select, Sheet, Small, s } from '@/ui/components';
import { colors } from '@/ui/theme';

export default function TestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const units = useUnits();
  const sensor = useSensor();
  const overview = useStored(() => getTest(id), [id]).data;
  const machine = useStored(async () => { const t = await getTest(id); return t?.test.machineId ? getMachine(t.test.machineId) : null; }, [id]).data;
  const machines = useStored(listAllMachines, []).data ?? [];
  const [dialog, setDialog] = useState<'menu' | 'delete' | 'file' | null>(null);
  const close = () => setDialog(null);
  if (!overview) return <Screen back={{ label: 'Back', href: '/' }} title="">{overview === null && <Small>This test is no longer on this device.</Small>}</Screen>;

  const { test, corners } = overview;
  const done = LOCATIONS.filter((k) => corners[k]);
  const next = LOCATIONS.find((k) => !corners[k]) ?? null;
  const backHref = test.machineId ? `/machine/${test.machineId}` : '/unfiled';

  const tile = (k: LocationKey) => {
    const c = corners[k];
    const isNext = k === next;
    return (
      <Pressable key={k} onPress={() => router.push(`/test/${id}/read?location=${k}`)} accessibilityRole="button"
        accessibilityLabel={`${LOCATION_NAMES[k]}, ${c ? `done, stroke ${formatLength(c.strokeMm, units)}` : isNext ? 'read next' : 'not read'}`}
        style={{
          flex: 1, minHeight: 80, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8, justifyContent: 'center', gap: 2,
          borderWidth: isNext ? 2 : 1, borderColor: c ? colors.green : isNext ? colors.blue : colors.inputBorder, backgroundColor: isNext ? colors.blueTint : colors.card,
        }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{LOCATION_NAMES[k]}</Text>
        <Text style={{ fontSize: 13, fontWeight: '600', color: c ? colors.green : isNext ? colors.blue : colors.muted }}>
          {c ? `Done · ${formatLength(c.strokeMm, units)}` : isNext ? 'Tap to read next' : 'Not read yet'}
        </Text>
      </Pressable>
    );
  };

  return (
    <Screen
      back={{ label: machine?.name ?? 'Unfiled quick tests', href: backHref as never }}
      title={done.length ? 'Test' : 'New test'}
      subtitle={sensorLine(sensor)}
      headerRight={<Button kind="small" label="More" onPress={() => setDialog('menu')} />}
    >
      <Field label="Test name (required)" value={test.name} required onSave={(t) => t.trim() && updateTest(id, { name: t.trim() })} />
      <Field label="Description (required)" value={test.description} required placeholder="Why the test is being done, or what was seen" onSave={(t) => updateTest(id, { description: t })} />
      <Pair>
        <Field label="Tested by" value={test.testedBy} placeholder="Name" onSave={(t) => updateTest(id, { testedBy: t })} />
        <Select<LoadCondition> label="Load condition" value={test.loadCondition} clearable={false}
          options={(Object.keys(LOAD_LABELS) as LoadCondition[]).map((value) => ({ value, label: LOAD_LABELS[value] }))}
          onChange={(v) => v && updateTest(id, { loadCondition: v })} />
      </Pair>

      {!test.machineId && (
        <Card style={{ padding: 12, gap: 8 }}>
          <Small>Quick test, not filed under a machine yet. It uses the starting warning limits until it is filed.</Small>
          <Button label="File under a machine" onPress={() => setDialog('file')} />
        </Card>
      )}

      <SectionTitle>Locations: {done.length} of 4 done</SectionTitle>
      <Card style={{ padding: 12, gap: 10 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', textAlign: 'center', color: colors.text }}>Discharge end</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>{tile('dischargeLeft')}{tile('dischargeRight')}</View>
        <View style={{ padding: 8, backgroundColor: colors.bg, borderRadius: 8 }}>
          <Text style={{ fontSize: 13, color: colors.muted, textAlign: 'center' }}>↑ Material flows from feed end to discharge end</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>{tile('feedLeft')}{tile('feedRight')}</View>
        <Text style={{ fontSize: 13, fontWeight: '600', textAlign: 'center', color: colors.text }}>Feed end · you stand here</Text>
      </Card>
      <Info>Left and right are called standing at the feed end, looking downstream with the material flow. This is printed on every report.</Info>
      <Button kind="primary" tall label="View report" disabled={done.length === 0} onPress={() => router.push(`/test/${id}/report`)} />
      <Small center>Saved automatically. Leave and come back any time.</Small>

      <Menu visible={dialog === 'menu'} title={test.name} onClose={close} items={[
        ...(test.machineId ? [{ label: 'Move to another machine', onPress: () => setDialog('file') }] : []),
        { label: 'Delete test', danger: true, onPress: () => setDialog('delete') },
      ]} />
      <Confirm visible={dialog === 'delete'} title="Delete this test?" confirmLabel="Delete"
        message="The test, its readings and its report will be removed from this device. This cannot be undone."
        onClose={close} onConfirm={async () => { await deleteTest(id); router.replace(backHref as never); }} />
      <Sheet visible={dialog === 'file'} title="File under a machine" onClose={close}>
        {machines.length === 0 && <Small>No machines yet. Add a company, site, area and machine from the home screen first.</Small>}
        {machines.map((m) => (
          <Pressable key={m.id} style={[s.sheetRow, { paddingVertical: 8 }]} accessibilityRole="button" onPress={async () => { close(); await updateTest(id, { machineId: m.id }); }}>
            <Text style={[s.sheetRowText, m.id === test.machineId && { fontWeight: '700', color: colors.blue }]}>{m.name}</Text>
            <Small>{m.path}</Small>
          </Pressable>
        ))}
      </Sheet>
    </Screen>
  );
}
