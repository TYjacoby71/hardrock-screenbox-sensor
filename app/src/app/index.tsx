import { router, type Href } from 'expo-router';
import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { brand } from '@/config/brand';
import { sensorLine, useSensor } from '@/sensor/store';
import { addCompany, addTest, listCompanies, listUnfiledTests, search, useStored } from '@/storage';
import { Button, Card, LinkRow, Prompt, Screen, SectionTitle, Small, s } from '@/ui/components';
import { colors, formatShortDate, plural } from '@/ui/theme';

export default function Home() {
  const sensor = useSensor();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const companies = useStored(listCompanies, []).data;
  const unfiled = useStored(listUnfiledTests, []).data ?? [];
  const hits = useStored(() => search(query), [query]).data ?? [];

  const quickTest = async () => {
    const id = await addTest(null, `Quick test ${formatShortDate(Date.now())}`);
    router.push(`/test/${id}`);
  };

  return (
    <Screen
      title={brand.appName}
      headerRight={<Button kind="small" label="Settings" onPress={() => router.push('/settings')} />}
      footer={<View style={{ padding: 16, paddingHorizontal: 20, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card }}><Small>Everything saves automatically. No account or internet needed.</Small></View>}
    >
      <Card style={{ paddingVertical: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={s.flex}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }}>{sensor.status === 'connected' ? `Sensor ${sensor.name} connected` : sensorLine(sensor)}</Text>
          <Small>{sensor.status === 'connected' ? `${sensor.isDemo ? 'Demo sensor' : 'Bluetooth'}${sensor.batteryPct != null ? ` · Battery ${sensor.batteryPct}%` : ''}` : 'Connect before taking a reading'}</Small>
        </View>
        <Button kind="small" label={sensor.status === 'connected' ? 'Change' : 'Connect'} onPress={() => router.push('/sensor')} />
      </Card>

      <Button kind="primary" tall label="Quick test" detail="Name and description only. File it under a machine later." onPress={quickTest} />

      <SectionTitle right="Saved on this device">Companies</SectionTitle>
      <TextInput
        style={s.input}
        value={query}
        onChangeText={setQuery}
        placeholder="Search company, site, machine or serial"
        placeholderTextColor={colors.muted}
        accessibilityLabel="Search"
        autoCorrect={false}
      />

      {query.trim() ? (
        hits.length === 0 ? <Small>Nothing matches "{query.trim()}".</Small> : (
          <Card>
            {hits.map((h, i) => (
              <LinkRow key={`${h.kind}-${h.id}-${i}`} title={h.title} line={h.subtitle} last={i === hits.length - 1} onPress={() => router.push(h.href as Href)} />
            ))}
          </Card>
        )
      ) : (
        <>
          {(companies ?? []).map((c) => (
            <Card key={c.id}>
              <LinkRow title={c.name} line={`${plural(c.sites, 'site')} · ${plural(c.areas, 'area')} · ${plural(c.machines, 'machine')}`} onPress={() => router.push(`/company/${c.id}`)} />
            </Card>
          ))}
          {companies && companies.length === 0 && <Small>No companies yet. Add one, or start with a quick test.</Small>}
          <Card>
            <LinkRow
              title="Unfiled quick tests"
              line={unfiled.length ? `${plural(unfiled.length, 'test')} waiting to be moved to a machine` : 'Tests waiting to be moved to a machine'}
              onPress={() => router.push('/unfiled')}
            />
          </Card>
          <Button kind="dashed" label="Add company" onPress={() => setAdding(true)} />
        </>
      )}

      <Prompt
        visible={adding}
        title="Add company"
        label="Company name"
        confirmLabel="Add"
        onClose={() => setAdding(false)}
        onSubmit={async (name) => router.push(`/company/${await addCompany(name)}`)}
      />
    </Screen>
  );
}
