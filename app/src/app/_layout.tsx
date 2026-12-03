import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getDb } from '@/storage/db';
import { getSetting, setSetting } from '@/storage';
import { flushSyncQueue } from '@/sync';
import { Disclosure } from '@/ui/Disclosure';
import { colors } from '@/ui/theme';

export default function RootLayout() {
  const [state, setState] = useState<'opening' | 'ready' | string>('opening');
  const [disclosed, setDisclosed] = useState<boolean | null>(null);

  useEffect(() => {
    getDb().then(
      async () => {
        setDisclosed((await getSetting('disclosureAcceptedAt')) !== null);
        setState('ready');
        // Send anything left over from last time, if sharing is on. Quietly; no signal is fine.
        flushSyncQueue().catch(() => {});
      },
      (e: Error) => setState(e.message || 'The saved data could not be opened.'),
    );
  }, []);

  if (state !== 'ready') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.bg }}>
        {state === 'opening' ? <ActivityIndicator color={colors.blue} /> : <Text style={{ fontSize: 15, color: colors.amberText, textAlign: 'center' }}>{state}</Text>}
      </View>
    );
  }

  if (disclosed === false) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <Disclosure onAccept={async () => { await setSetting('disclosureAcceptedAt', String(Date.now())); setDisclosed(true); }} />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
    </SafeAreaProvider>
  );
}
