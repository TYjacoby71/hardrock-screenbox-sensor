import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { ANALYSIS_VERSION } from '@/analysis';
import { brand } from '@/config/brand';
import { sensorLine, useSensor } from '@/sensor/store';
import { getSyncOptIn, setSyncOptIn, setUnits, syncCounts, useStored, useUnits } from '@/storage';
import { SYNC, flushSyncQueue, isSyncConfigured } from '@/sync';
import { Button, Card, Info, Pair, Screen, SectionTitle, Small } from '@/ui/components';
import { colors } from '@/ui/theme';

export default function Settings() {
  const units = useUnits();
  const sensor = useSensor();
  const sharingOn = isSyncConfigured();
  const optIn = useStored(getSyncOptIn, []).data ?? true;
  const counts = useStored(syncCounts, []).data;
  const [sending, setSending] = useState(false);

  const sendNow = async () => {
    setSending(true);
    await flushSyncQueue();
    setSending(false);
  };

  return (
    <Screen back={{ label: 'Home', href: '/' }} title="Settings">
      <SectionTitle>Units</SectionTitle>
      <Pair>
        <Button label="Millimetres" kind={units === 'mm' ? 'primary' : 'outline'} onPress={() => setUnits('mm')} />
        <Button label="Inches" kind={units === 'in' ? 'primary' : 'outline'} onPress={() => setUnits('in')} />
      </Pair>
      <Info>Measurements are always stored in millimetres. This switch only changes what is shown. A PDF keeps the units showing when it was exported.</Info>

      <SectionTitle>Sensor</SectionTitle>
      <Card style={{ padding: 16, gap: 12 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{sensorLine(sensor)}</Text>
        <Button label={sensor.status === 'connected' ? 'Change sensor' : 'Connect a sensor'} onPress={() => router.push('/sensor')} />
      </Card>

      {sharingOn && (
        <>
          <SectionTitle>Sharing reports</SectionTitle>
          <Card style={{ padding: 16, gap: 12 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>Send finished reports to {SYNC.label}</Text>
            <Small>A whole report is sent after its four readings are taken. It waits until the phone has a connection, so you can read with no signal and it goes up later.</Small>
            <Pair>
              <Button label="On" kind={optIn ? 'primary' : 'outline'} onPress={() => setSyncOptIn(true)} />
              <Button label="Off" kind={!optIn ? 'primary' : 'outline'} onPress={() => setSyncOptIn(false)} />
            </Pair>
            {counts && (counts.pending > 0 || counts.sent > 0) && (
              <Small>
                {counts.sent} sent{counts.pending > 0 ? ` · ${counts.pending} waiting to send` : ''}.
              </Small>
            )}
            {optIn && counts && counts.pending > 0 && (
              <Button label={sending ? 'Sending…' : 'Send now'} disabled={sending} onPress={sendNow} />
            )}
          </Card>
        </>
      )}

      <SectionTitle>About</SectionTitle>
      <Card style={{ padding: 16, gap: 4 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{brand.appName}</Text>
        <Small>App version {Constants.expoConfig?.version ?? '0.1.0'} · Analysis version {ANALYSIS_VERSION}</Small>
        <Small>
          {sharingOn
            ? `Data is stored on this device. When sharing is on, finished reports are sent to ${SYNC.label}.`
            : 'All data is stored on this device. Nothing is sent anywhere unless you export or send a report.'}
        </Small>
      </Card>
      <View />
    </Screen>
  );
}
