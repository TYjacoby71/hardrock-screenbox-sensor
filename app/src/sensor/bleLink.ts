/**
 * The real Bluetooth link, using react-native-ble-plx.
 *
 * The library is native code. It is not inside Expo Go or a web browser, so
 * it is loaded only when asked for, and a plain message is given when it is
 * missing. Use a development build on a phone to talk to a real sensor.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import { brand } from '../config/brand';
import type { FoundSensor, SensorLink } from './link';
import { COMMAND_UUID, DATA_UUID, SERVICE_UUID, STATUS_UUID, fromBase64, toBase64 } from './protocol';

type BleModule = typeof import('react-native-ble-plx');
type BleManager = import('react-native-ble-plx').BleManager;
type Device = import('react-native-ble-plx').Device;

export class BluetoothUnavailable extends Error {}

let manager: BleManager | null = null;

function getManager(): BleManager {
  if (manager) return manager;
  if (Platform.OS === 'web') throw new BluetoothUnavailable('Bluetooth sensors need the phone app. In a browser, use the demo sensor.');
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ble: BleModule = require('react-native-ble-plx');
    manager = new ble.BleManager();
    return manager;
  } catch {
    throw new BluetoothUnavailable('Bluetooth is not included in this build of the app (Expo Go does not carry it). Install a development build, or use the demo sensor.');
  }
}

/** Android asks for Bluetooth permission at run time. iPhone asks by itself on first use. */
async function requestPermissions(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const api = typeof Platform.Version === 'number' ? Platform.Version : parseInt(String(Platform.Version), 10);
  const wanted = api >= 31
    ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
    : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(wanted);
  if (wanted.some((p) => result[p] !== PermissionsAndroid.RESULTS.GRANTED)) {
    throw new BluetoothUnavailable('Bluetooth permission was refused. Allow it for this app in the phone settings, then try again.');
  }
}

async function waitUntilPoweredOn(m: BleManager): Promise<void> {
  const state = await m.state();
  if (state === 'PoweredOn') return;
  if (state === 'PoweredOff') throw new BluetoothUnavailable('Bluetooth is switched off. Turn it on and try again.');
  if (state === 'Unauthorized') throw new BluetoothUnavailable('This app is not allowed to use Bluetooth. Allow it in the phone settings.');
  if (state === 'Unsupported') throw new BluetoothUnavailable('This phone does not support Bluetooth Low Energy.');
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { sub.remove(); reject(new BluetoothUnavailable('Bluetooth did not start. Turn it off and on, then try again.')); }, 5000);
    const sub = m.onStateChange((s) => {
      if (s === 'PoweredOn') { clearTimeout(timer); sub.remove(); resolve(); }
    }, true);
  });
}

/** Looks for sensors until the returned function is called. */
export async function scanForSensors(onFound: (sensor: FoundSensor) => void, onError: (e: Error) => void): Promise<() => void> {
  const m = getManager();
  await requestPermissions();
  await waitUntilPoweredOn(m);
  await m.startDeviceScan([SERVICE_UUID], { allowDuplicates: false }, (error, device) => {
    if (error) { onError(new Error(error.message)); return; }
    if (!device) return;
    const name = device.localName ?? device.name ?? '';
    // The service filter should be enough; the name check guards against look-alikes.
    if (name && !name.startsWith(brand.sensorNamePrefix)) return;
    onFound({ id: device.id, name: name || 'Sensor', rssi: device.rssi ?? null });
  });
  return () => { void m.stopDeviceScan(); };
}

export async function connectBle(id: string): Promise<SensorLink> {
  const m = getManager();
  await requestPermissions();
  await waitUntilPoweredOn(m);
  await m.stopDeviceScan();
  // 247 is the largest packet both phone families agree on; it carries 40 samples.
  let device: Device = await m.connectToDevice(id, { requestMTU: 247, timeout: 10000 });
  device = await device.discoverAllServicesAndCharacteristics();

  const statusListeners = new Set<(b: Uint8Array) => void>();
  const dataListeners = new Set<(b: Uint8Array) => void>();
  const disconnectListeners = new Set<() => void>();

  const statusSub = device.monitorCharacteristicForService(SERVICE_UUID, STATUS_UUID, (error, c) => {
    if (error || !c?.value) return;
    const bytes = fromBase64(c.value);
    statusListeners.forEach((l) => l(bytes));
  });
  const dataSub = device.monitorCharacteristicForService(SERVICE_UUID, DATA_UUID, (error, c) => {
    if (error || !c?.value) return;
    const bytes = fromBase64(c.value);
    dataListeners.forEach((l) => l(bytes));
  });
  const disconnectSub = device.onDisconnected(() => {
    disconnectListeners.forEach((l) => l());
  });

  return {
    name: device.localName ?? device.name ?? 'Sensor',
    isDemo: false,
    async write(command) {
      await device.writeCharacteristicWithResponseForService(SERVICE_UUID, COMMAND_UUID, toBase64(command));
    },
    onStatus(l) { statusListeners.add(l); return () => { statusListeners.delete(l); }; },
    onData(l) { dataListeners.add(l); return () => { dataListeners.delete(l); }; },
    onDisconnect(l) { disconnectListeners.add(l); return () => { disconnectListeners.delete(l); }; },
    async close() {
      statusSub.remove(); dataSub.remove(); disconnectSub.remove();
      try { await device.cancelConnection(); } catch { /* already gone */ }
      disconnectListeners.forEach((l) => l());
    },
  };
}
