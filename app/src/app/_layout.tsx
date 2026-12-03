import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getDb } from '@/storage/db';
import { colors } from '@/ui/theme';

export default function RootLayout() {
  const [state, setState] = useState<'opening' | 'ready' | string>('opening');
  useEffect(() => {
    getDb().then(() => setState('ready'), (e: Error) => setState(e.message || 'The saved data could not be opened.'));
  }, []);

  if (state !== 'ready') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.bg }}>
        {state === 'opening' ? <ActivityIndicator color={colors.blue} /> : <Text style={{ fontSize: 15, color: colors.amberText, textAlign: 'center' }}>{state}</Text>}
      </View>
    );
  }
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
    </SafeAreaProvider>
  );
}
