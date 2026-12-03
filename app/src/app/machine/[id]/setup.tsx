import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { DEFAULT_LIMITS, lengthInputText, parseLengthToMm, type WarningLimits } from '@/analysis';
import {
  DRIVE_LABELS, EMPTY_DECK, MOTION_LABELS, MOUNTING_LABELS, SCREENING_LABELS, getMachine, updateMachine, useStored, useUnits,
  type AdvancedData, type DeckMedia, type Machine,
} from '@/storage';
import { deletePhoto, pickPhoto } from '@/storage/photos';
import { Button, Card, Field, Menu, Notice, Pair, Screen, SectionTitle, Select, Small, goUp, type Option } from '@/ui/components';
import { colors } from '@/ui/theme';

const options = <T extends string>(labels: Record<T, string>): Option<T>[] => (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
const numberOrNull = (text: string): number | null => {
  const v = parseFloat(text.replace(',', '.'));
  return isFinite(v) ? v : null;
};
const numText = (v: number | null | undefined) => (v == null ? '' : String(v));

export default function MachineSetup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const units = useUnits();
  const machine = useStored(() => getMachine(id), [id]).data;
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [photoMenu, setPhotoMenu] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  if (!machine) return <Screen back={{ label: 'Back', href: '/' }} title="Machine setup">{null}</Screen>;

  const save = (patch: Parameters<typeof updateMachine>[1]) => updateMachine(id, patch);
  const limits = machine.limits;
  const saveLimit = (key: keyof WarningLimits, text: string, isLength = false) => {
    const v = isLength ? parseLengthToMm(text, units) : numberOrNull(text);
    // An emptied box goes back to the starting default rather than switching the check off by accident.
    save({ limits: { ...limits, [key]: v == null || v < 0 ? DEFAULT_LIMITS[key] : v } });
  };
  const advanced = machine.advanced;
  const saveAdvanced = (patch: Partial<AdvancedData>) => save({ advanced: { ...advanced, ...patch } });
  const deckCount = machine.decks ?? 1;
  const deck = (i: number): DeckMedia => advanced.decks[i] ?? EMPTY_DECK;
  const saveDeck = (i: number, patch: Partial<DeckMedia>) => {
    const decks = Array.from({ length: Math.max(deckCount, advanced.decks.length) }, (_, n) => deck(n));
    decks[i] = { ...decks[i], ...patch };
    saveAdvanced({ decks });
  };

  const addPhoto = async (source: 'camera' | 'library') => {
    setPhotoError(null);
    try {
      const uri = await pickPhoto(source);
      if (uri) { deletePhoto(machine.photoUri); await save({ photoUri: uri }); }
    } catch (e) {
      setPhotoError((e as Error).message || 'The photo could not be added.');
    }
  };

  const lengthLabel = (name: string) => `${name} (${units})`;

  return (
    <Screen back={{ label: machine.name, href: `/machine/${id}` }} title="Machine setup" subtitle="Only name and description are required. Fill the rest any time.">
      <Field label="Machine name (required)" value={machine.name} required onSave={(t) => t.trim() && save({ name: t.trim() })} />
      <Field label="Description (required)" value={machine.description} required onSave={(t) => save({ description: t })} />
      <Pair>
        <Field label="Make" value={machine.make} placeholder="Manufacturer" onSave={(t) => save({ make: t })} />
        <Field label="Model number" value={machine.model} placeholder="Model" onSave={(t) => save({ model: t })} />
      </Pair>
      <Field label="Serial number" value={machine.serial} placeholder="From the nameplate" onSave={(t) => save({ serial: t })} />
      {machine.photoUri ? (
        <Card style={{ padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Image source={{ uri: machine.photoUri }} style={{ width: 72, height: 72, borderRadius: 8 }} accessibilityLabel="Nameplate or machine photo" />
          <View style={{ flex: 1 }}><Button label="Change photo" onPress={() => setPhotoMenu(true)} /></View>
        </Card>
      ) : (
        <Button kind="dashed" label="Add nameplate or machine photo" onPress={() => setPhotoMenu(true)} style={{ backgroundColor: colors.card }} />
      )}
      {!!photoError && <Notice>{photoError}</Notice>}

      <SectionTitle>Screen type</SectionTitle>
      <Select label="Drive type" value={machine.driveType} options={options(DRIVE_LABELS)} onChange={(v) => save({ driveType: v })} />
      <Select label="Motion" value={machine.motion} options={options(MOTION_LABELS)} onChange={(v) => save({ motion: v })} />
      <Select label="Mounting" value={machine.mounting} options={options(MOUNTING_LABELS)} onChange={(v) => save({ mounting: v })} />
      <Pair>
        <Select label="Number of decks" value={machine.decks} options={[1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))} onChange={(v) => save({ decks: v })} />
        <Select label="Screening" value={machine.screening} options={options(SCREENING_LABELS)} onChange={(v) => save({ screening: v })} />
      </Pair>

      <SectionTitle>Nameplate values</SectionTitle>
      <Pair>
        <Field label="Speed (rpm)" value={numText(machine.nameplateRpm)} keyboardType="decimal-pad" onSave={(t) => save({ nameplateRpm: numberOrNull(t) })} />
        <Field label={lengthLabel('Stroke')} value={lengthInputText(machine.nameplateStrokeMm, units)} keyboardType="decimal-pad" onSave={(t) => save({ nameplateStrokeMm: parseLengthToMm(t, units) })} />
      </Pair>

      <SectionTitle>Warning limits</SectionTitle>
      <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 12 }}>
        <Pair>
          <Field label="Stroke caution (%)" value={numText(limits.strokeCautionPct)} keyboardType="decimal-pad" onSave={(t) => saveLimit('strokeCautionPct', t)} />
          <Field label="Stroke warning (%)" value={numText(limits.strokeWarningPct)} keyboardType="decimal-pad" onSave={(t) => saveLimit('strokeWarningPct', t)} />
        </Pair>
        <Pair>
          <Field label={lengthLabel('Lateral caution')} value={lengthInputText(limits.lateralCautionMm, units)} keyboardType="decimal-pad" onSave={(t) => saveLimit('lateralCautionMm', t, true)} />
          <Field label={lengthLabel('Lateral limit')} value={lengthInputText(limits.lateralWarningMm, units)} keyboardType="decimal-pad" onSave={(t) => saveLimit('lateralWarningMm', t, true)} />
        </Pair>
        <Pair>
          <Field label="Lateral limit (% of stroke)" value={numText(limits.lateralWarningPctOfStroke)} keyboardType="decimal-pad" onSave={(t) => saveLimit('lateralWarningPctOfStroke', t)} />
          <View />
        </Pair>
        <Pair>
          <Field label="Speed caution (%)" value={numText(limits.speedCautionPct)} keyboardType="decimal-pad" onSave={(t) => saveLimit('speedCautionPct', t)} />
          <Field label="Speed off nameplate (%)" value={numText(limits.speedWarningPct)} keyboardType="decimal-pad" onSave={(t) => saveLimit('speedWarningPct', t)} />
        </Pair>
        <Pair>
          <Field label="G-force from (g)" value={numText(limits.gMin)} keyboardType="decimal-pad" onSave={(t) => saveLimit('gMin', t)} />
          <Field label="G-force to (g)" value={numText(limits.gMax)} keyboardType="decimal-pad" onSave={(t) => saveLimit('gMax', t)} />
        </Pair>
        <Pair>
          <Field label="Angle caution (°)" value={numText(limits.angleCautionDeg)} keyboardType="decimal-pad" onSave={(t) => saveLimit('angleCautionDeg', t)} />
          <Field label="Angle warning (°)" value={numText(limits.angleWarningDeg)} keyboardType="decimal-pad" onSave={(t) => saveLimit('angleWarningDeg', t)} />
        </Pair>
        <Small>Starting defaults. Replace them with the manufacturer's limits when you have them.</Small>
        <Button label="Reset to starting defaults" onPress={() => save({ limits: { ...DEFAULT_LIMITS } })} />
      </Card>

      <Pressable onPress={() => setAdvancedOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: advancedOpen }}
        style={{ minHeight: 44, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.8 }}>Advanced data (optional)</Text>
        <Text style={{ fontSize: 14, fontWeight: '600', color: colors.blue }}>{advancedOpen ? 'Hide' : 'Show'}</Text>
      </Pressable>
      {advancedOpen && (
        <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 12 }}>
          <Small>Fill in what you already know. Screen media and added parts change the static weight, so record them here when known.</Small>
          {Array.from({ length: deckCount }, (_, i) => (
            <React.Fragment key={i}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>Deck {i + 1} media</Text>
              <Pair>
                <Field label="Media type" value={deck(i).mediaType} placeholder="Wire, poly, rubber" onSave={(t) => saveDeck(i, { mediaType: t })} />
                <Field label="Opening" value={deck(i).opening} placeholder="e.g. 25 mm" onSave={(t) => saveDeck(i, { opening: t })} />
              </Pair>
              <Pair>
                <Field label="Wire or panel size" value={deck(i).wireOrPanelSize} placeholder="Optional" onSave={(t) => saveDeck(i, { wireOrPanelSize: t })} />
                <Field label="Media weight" value={deck(i).mediaWeight} placeholder="Optional" onSave={(t) => saveDeck(i, { mediaWeight: t })} />
              </Pair>
            </React.Fragment>
          ))}
          <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>Machine and duty</Text>
          <Pair>
            <Field label="Static load" value={machine.staticLoad} placeholder="If known" onSave={(t) => save({ staticLoad: t })} />
            <Field label="Dynamic load" value={machine.dynamicLoad} placeholder="If known" onSave={(t) => save({ dynamicLoad: t })} />
          </Pair>
          <Pair>
            <Field label="Added weight" value={advanced.addedWeight} placeholder="Liners, spray bars" onSave={(t) => saveAdvanced({ addedWeight: t })} />
            <Field label="Motor power" value={advanced.motorPower} placeholder="Optional" onSave={(t) => saveAdvanced({ motorPower: t })} />
          </Pair>
          <Pair>
            <Field label="Spring type and count" value={advanced.springs} placeholder="Optional" onSave={(t) => saveAdvanced({ springs: t })} />
            <Field label="Feed rate" value={advanced.feedRate} placeholder="Optional" onSave={(t) => saveAdvanced({ feedRate: t })} />
          </Pair>
          <Field label="Material and notes" value={advanced.materialNotes} placeholder="Optional" multiline onSave={(t) => saveAdvanced({ materialNotes: t })} />
        </Card>
      )}

      <Button kind="primary" tall label="Done" onPress={() => goUp(`/machine/${id}`)} />
      <Small center>Every change is saved as you make it.</Small>

      <Menu visible={photoMenu} title="Nameplate or machine photo" onClose={() => setPhotoMenu(false)} items={[
        { label: 'Take a photo', onPress: () => addPhoto('camera') },
        { label: 'Choose from photos', onPress: () => addPhoto('library') },
        ...(machine.photoUri ? [{ label: 'Remove photo', danger: true, onPress: () => { deletePhoto(machine.photoUri); save({ photoUri: null }); } }] : []),
      ]} />
    </Screen>
  );
}
