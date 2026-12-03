import Constants from 'expo-constants';
import { router } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { ANALYSIS_VERSION } from '@/analysis';
import { brand } from '@/config/brand';
import { sensorLine, useSensor } from '@/sensor/store';
import { setUnits, useUnits } from '@/storage';
import { Button, Card, Info, Pair, Screen, SectionTitle, Small } from '@/ui/components';
import { colors } from '@/ui/theme';

export default function Settings() {
  const units = useUnits();
  const sensor = useSensor();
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

      <SectionTitle>About</SectionTitle>
      <Card style={{ padding: 16, gap: 4 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{brand.appName}</Text>
        <Small>App version {Constants.expoConfig?.version ?? '0.1.0'} · Analysis version {ANALYSIS_VERSION}</Small>
        <Small>All data is stored on this device. Nothing is sent anywhere unless you export or send a report.</Small>
      </Card>
      <View />
    </Screen>
  );
}
