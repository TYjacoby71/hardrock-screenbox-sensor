import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { addMachine, deleteArea, duplicateMachine, getAreaPath, listMachines, pathText, updateArea, useStored } from '@/storage';
import { Button, Card, Confirm, Info, LinkRow, Menu, Prompt, Screen, SectionTitle, Small } from '@/ui/components';
import { machineListLines } from '@/ui/machineText';
import { openMachineSetup } from '@/ui/components';

export default function AreaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = useStored(() => getAreaPath(id), [id]).data;
  const machines = useStored(() => listMachines(id), [id]).data;
  const [dialog, setDialog] = useState<'menu' | 'edit' | 'delete' | 'add' | null>(null);
  const close = () => setDialog(null);
  const current = (machines ?? []).filter((m) => !m.machine.archivedAt);
  const replaced = (machines ?? []).filter((m) => m.machine.archivedAt);

  const row = (item: NonNullable<typeof machines>[number], withDuplicate: boolean) => {
    const m = item.machine;
    const lines = machineListLines(m, item.reports, item.latest);
    // A fresh copy still needs its own serial number and photo, so it opens on the setup form.
    const needsSetup = !m.archivedAt && item.reports === 0 && !!m.copiedFrom && !m.serial;
    return (
      <Card key={m.id}>
        <LinkRow title={m.name} line={lines.line} extra={lines.extra} extraColor={lines.extraColor}
          onPress={() => needsSetup ? openMachineSetup(m.id) : router.push(`/machine/${m.id}`)} />
        {withDuplicate && (
          <View style={{ borderTopWidth: 1, borderTopColor: '#D9DCE3' }}>
            <Button kind="link" label="Duplicate configuration" style={{ alignItems: 'flex-start' }}
              onPress={async () => openMachineSetup(await duplicateMachine(m.id))} />
          </View>
        )}
      </Card>
    );
  };

  return (
    <Screen
      back={{ label: path?.company.name ?? 'Company', href: path ? `/company/${path.company.id}` : '/' }}
      title={path?.area.name ?? ''}
      subtitle={path ? pathText(path) : undefined}
      headerRight={<Button kind="small" label="Edit" onPress={() => setDialog('menu')} />}
    >
      <SectionTitle>Machines</SectionTitle>
      {current.map((m) => row(m, true))}
      {machines && current.length === 0 && <Small>No machines in this area yet.</Small>}
      <Button kind="dashed" label="Add machine" onPress={() => setDialog('add')} />
      <Info>Duplicate copies the setup: type, decks, nameplate values and warning limits. It never copies the serial number, photo or reports.</Info>
      {replaced.length > 0 && (
        <>
          <SectionTitle>Replaced boxes</SectionTitle>
          {replaced.map((m) => row(m, false))}
        </>
      )}
      <View />

      <Menu visible={dialog === 'menu'} title={path?.area.name ?? ''} onClose={close} items={[
        { label: 'Edit area name and description', onPress: () => setDialog('edit') },
        { label: 'Delete area', danger: true, onPress: () => setDialog('delete') },
      ]} />
      <Prompt visible={dialog === 'edit'} title="Edit area" label="Area name" initial={path?.area.name} secondLabel="What is in it (optional)" secondInitial={path?.area.description}
        onClose={close} onSubmit={(name, description) => updateArea(id, { name, description })} />
      <Confirm visible={dialog === 'delete'} title="Delete this area?" confirmLabel="Delete"
        message={`${path?.area.name ?? 'This area'} and all its machines and reports will be removed from this device. This cannot be undone.`}
        onClose={close} onConfirm={async () => { const back = path ? `/company/${path.company.id}` : '/'; await deleteArea(id); router.replace(back as never); }} />
      <Prompt visible={dialog === 'add'} title="Add machine" label="Machine name" confirmLabel="Add" onClose={close}
        onSubmit={async (name) => openMachineSetup(await addMachine(id, name))} />
    </Screen>
  );
}
