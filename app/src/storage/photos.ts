/** Machine photos are copied into the app's own folder so they stay with the data. */
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { newId } from './index';

export class PhotoError extends Error {}

/** Opens the camera or the photo library. Returns the saved file's address, or null if cancelled. */
export async function pickPhoto(source: 'camera' | 'library'): Promise<string | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new PhotoError('Camera permission was refused. Allow it for this app in the phone settings.');
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  const picked = result.assets[0].uri;
  // A browser has no app folder; keep the address it gave.
  if (Platform.OS === 'web') return picked;
  const extension = picked.match(/\.(\w{3,4})(?:\?|$)/)?.[1] ?? 'jpg';
  const destination = new File(Paths.document, `machine-${newId()}.${extension}`);
  await new File(picked).copy(destination);
  return destination.uri;
}

export function deletePhoto(uri: string | null): void {
  if (!uri || Platform.OS === 'web') return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // The picture is already gone; nothing to do.
  }
}
