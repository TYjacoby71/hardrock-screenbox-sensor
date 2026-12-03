import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import type { FoundSensor } from '@/sensor/link';
import { connectDemoSensor, connectSensor, disconnectSensor, useSensor } from '@/sensor/store';
import { Button, Card, Info, LinkRow, Notice, Screen, SectionTitle, Small, goBack } from '@/ui/components';
import { colors } from '@/ui/theme';

export default function SensorScreen() {
  const sensor = useSensor();
  const [found, setFound] = useState<FoundSensor[]>([]);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);

  const stopScan = () => { stop.current?.(); stop.current = null; setScanning(false); };
  useEffect(() => stopScan, []);

  const startScan = async () => {
    setError(null); setFound([]); setScanning(true);
    try {
      const { scanForSensors } = await import('@/sensor/bleLink');
      stop.current = await scanForSensors(
        (sensorFound) => setFound((list) => (list.some((x) => x.id === sensorFound.id) ? list : [...list, sensorFound])),
        (e) => { setError(e.message); stopScan(); }
      );
      // Stop by itself after 20 seconds to save the phone's battery.
      setTimeout(() => stopScan(), 20000);
    } catch (e) {
      setError((e as Error).message);
      setScanning(false);
    }
  };

  const connect = async (f: FoundSensor) => { stopScan(); await connectSensor(f); };

  return (
    <Screen back={{ label: 'Back', href: '/', history: true }} title="Sensor" subtitle="One sensor, moved to each of the four locations.">
      {sensor.status === 'connected' ? (
        <Card style={{ padding: 16, gap: 12 }}>
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: colors.green }}>Sensor {sensor.name} connected</Text>
            <Small>{sensor.isDemo ? 'Demo sensor: made-up readings for trying the app' : 'Bluetooth'}{sensor.batteryPct != null ? ` · Battery ${sensor.batteryPct}%` : ''}{sensor.firmware ? ` · Firmware ${sensor.firmware}` : ''}</Small>
          </View>
          <Button kind="primary" label="Done" onPress={() => goBack('/')} />
          <Button label="Disconnect" onPress={() => disconnectSensor()} />
        </Card>
      ) : sensor.status === 'connecting' ? (
        <Card style={{ padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <ActivityIndicator color={colors.blue} />
          <Text style={{ fontSize: 15, color: colors.text }}>Connecting{sensor.name ? ` to ${sensor.name}` : ''}…</Text>
        </Card>
      ) : null}

      {!!(error ?? sensor.error) && <Notice>{error ?? sensor.error}</Notice>}

      {sensor.status === 'disconnected' && (
        <>
          <SectionTitle>Bluetooth sensors</SectionTitle>
          <Small>Switch the sensor on. Its light blinks blue when it is ready to pair.</Small>
          {found.length > 0 && (
            <Card>
              {found.map((f, i) => (
                <LinkRow key={f.id} title={f.name} line={f.rssi != null ? `Signal ${f.rssi} dBm` : undefined} last={i === found.length - 1} onPress={() => connect(f)} />
              ))}
            </Card>
          )}
          {scanning
            ? <Button label="Searching… tap to stop" onPress={stopScan} />
            : <Button kind="primary" label="Search for sensors" onPress={startScan} />}

          <SectionTitle>No sensor to hand</SectionTitle>
          <Button label="Use the demo sensor" onPress={() => connectDemoSensor()} />
          <Info>The demo sensor makes up realistic readings so the app can be tried, or shown to someone, without hardware. Its reports are labelled as demo data.</Info>
        </>
      )}
    </Screen>
  );
}
