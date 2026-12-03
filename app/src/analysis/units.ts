/** Lengths are stored in millimetres. Convert only for display and PDF export. */
export type Units = 'mm' | 'in';

export const MM_PER_INCH = 25.4;

export function lengthValue(mm: number, units: Units): number {
  return units === 'in' ? mm / MM_PER_INCH : mm;
}

/** "9.1" in mm, "0.358" in inches. */
export function formatLengthNumber(mm: number, units: Units): string {
  return units === 'in' ? (mm / MM_PER_INCH).toFixed(3) : mm.toFixed(1);
}

/** "9.1 mm" or "0.358 in". */
export function formatLength(mm: number, units: Units): string {
  return `${formatLengthNumber(mm, units)} ${units}`;
}

/** Text typed in the current units to millimetres. Returns null when empty or not a number. */
export function parseLengthToMm(text: string, units: Units): number | null {
  const v = parseFloat(text.replace(',', '.'));
  if (!isFinite(v)) return null;
  return units === 'in' ? v * MM_PER_INCH : v;
}

/** Millimetres to text for an input box in the current units. */
export function lengthInputText(mm: number | null | undefined, units: Units): string {
  if (mm == null) return '';
  const v = units === 'in' ? mm / MM_PER_INCH : mm;
  return String(Math.round(v * 10000) / 10000);
}
