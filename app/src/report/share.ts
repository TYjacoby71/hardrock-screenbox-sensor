/** Getting a report or raw data out of the app: print/save, or the phone's share sheet. */
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { RawCapture } from '../analysis/types';

const safeName = (text: string) => text.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-') || 'report';

/** Opens the phone's print and save-as-PDF dialog. */
export async function exportPdf(html: string): Promise<void> {
  if (Platform.OS === 'web') { printInBrowser(html); return; }
  await Print.printAsync({ html });
}

/** In a browser the report opens in its own tab with the print dialog, where "Save as PDF" is offered. */
function printInBrowser(html: string): void {
  const tab = window.open('', '_blank');
  if (!tab) throw new Error('The browser blocked the report tab. Allow pop-ups for this page and try again.');
  tab.document.open();
  tab.document.write(html);
  tab.document.close();
  tab.focus();
  setTimeout(() => tab.print(), 300);
}

/** Makes the PDF file and opens the share sheet (email, messages, files). */
export async function sendPdf(html: string, name: string): Promise<void> {
  if (Platform.OS === 'web') { printInBrowser(html); return; }
  const { uri } = await Print.printToFileAsync({ html });
  // Give the file a readable name instead of the random one it is made with.
  const named = new File(Paths.cache, `${safeName(name)}.pdf`);
  if (named.exists) named.delete();
  await new File(uri).move(named);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(named.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Send report' });
}

/** The raw capture as a spreadsheet-friendly text file: time and acceleration in g on the sensor's own axes. */
export function captureToCsv(capture: RawCapture): string {
  const lines = [`# sample_rate_hz=${capture.sampleRateHz}, g_per_count=${capture.gPerCount}, axes are the sensor's own (X flow arrow, Y up mark, Z out of lid)`, 'time_s,x_g,y_g,z_g'];
  const n = capture.samples.length / 3;
  for (let i = 0; i < n; i++) {
    lines.push(`${(i / capture.sampleRateHz).toFixed(5)},${(capture.samples[i * 3] * capture.gPerCount).toFixed(4)},${(capture.samples[i * 3 + 1] * capture.gPerCount).toFixed(4)},${(capture.samples[i * 3 + 2] * capture.gPerCount).toFixed(4)}`);
  }
  return lines.join('\n');
}

export async function shareCsv(csv: string, name: string): Promise<void> {
  const fileName = `${safeName(name)}.csv`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = fileName; a.click();
    URL.revokeObjectURL(url);
    return;
  }
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  await file.write(csv);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: 'Export raw data' });
}
