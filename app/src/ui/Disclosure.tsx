/**
 * The notice shown once, the first time the app is opened. It tells the
 * technician plainly what the app does with data, and (when a build has it
 * switched on) that finished reports are sent to the back office.
 *
 * It must be accepted before the app is used, and it is remembered after.
 */
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { brand } from '@/config/brand';
import { SYNC, isSyncConfigured } from '@/sync';
import { Button } from '@/ui/components';
import { colors } from '@/ui/theme';

export function Disclosure({ onAccept }: { onAccept: () => void }) {
  const sharing = isSyncConfigured();
  const line = (t: string) => <Text style={{ fontSize: 15, lineHeight: 22, color: colors.text }}>{t}</Text>;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingHorizontal: 24, paddingTop: 72, paddingBottom: 32 }}>
      <Text style={{ fontSize: 24, fontWeight: '700', color: colors.text, marginBottom: 6 }}>{brand.appName}</Text>
      <Text style={{ fontSize: 16, fontWeight: '600', color: colors.muted, marginBottom: 20 }}>How this app handles data</Text>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 16 }}>
        {line('Your readings, machines, photos and reports are saved on this phone.')}
        {line('When you take a reading, the phone records where it is, so the machine can be placed on a map. You can turn location off in your phone settings; the app still works without it.')}
        {sharing
          ? line(`Finished reports — the measurements, machine details and location — are sent to ${SYNC.label} to support the equipment and track screens over time. You can turn this off in Settings.`)
          : line('Nothing is sent anywhere unless you export or send a report yourself.')}
        {line('This app is for field technicians. By continuing you confirm you understand what it collects.')}
      </ScrollView>

      <Button kind="primary" tall label="I understand" onPress={onAccept} style={{ marginTop: 20 }} />
    </View>
  );
}
