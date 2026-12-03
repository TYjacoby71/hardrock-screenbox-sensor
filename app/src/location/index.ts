/**
 * Where the phone is, for putting a machine on the map.
 *
 * Location is optional. If the user says no, or the phone cannot get a fix,
 * every function here returns null and the rest of the app carries on.
 * Positions stay on this device with the rest of the data.
 */
import * as Location from 'expo-location';
import { Linking, Platform } from 'react-native';
import type { GeoPoint } from '../storage/types';

/**
 * Shows the phone's own "allow location?" question the first time. After that
 * the phone remembers the answer and this returns straight away.
 */
export async function askForLocation(): Promise<boolean> {
  try {
    const now = await Location.getForegroundPermissionsAsync();
    if (now.granted) return true;
    if (!now.canAskAgain) return false;
    return (await Location.requestForegroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** The phone's position now, or null if it is not allowed or takes longer than the timeout. */
export async function currentPosition(timeoutMs = 10000): Promise<GeoPoint | null> {
  try {
    if (!(await askForLocation())) return null;
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    if (!fix) return null;
    const { latitude, longitude, accuracy } = fix.coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    return { latitude, longitude, accuracyM: accuracy ?? null };
  } catch {
    return null;
  }
}

/** "40.71234, -116.10456" */
export const formatPoint = (p: GeoPoint) => `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`;

/** Opens the phone's map app with a pin at the point. */
export async function openInMaps(p: GeoPoint, label: string): Promise<void> {
  const at = `${p.latitude},${p.longitude}`;
  const url = Platform.OS === 'ios'
    ? `maps://?q=${encodeURIComponent(label)}&ll=${at}`
    : Platform.OS === 'android'
      ? `geo:${at}?q=${at}(${encodeURIComponent(label)})`
      : `https://www.google.com/maps/search/?api=1&query=${at}`;
  try {
    await Linking.openURL(url);
  } catch {
    await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${at}`);
  }
}
