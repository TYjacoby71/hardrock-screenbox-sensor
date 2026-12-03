/** Colours and sizes from the wireframe. */
export const colors = {
  bg: '#F4F5F7',
  card: '#FFFFFF',
  border: '#D9DCE3',
  inputBorder: '#B8BDC9',
  text: '#16181D',
  muted: '#5B6270',
  blue: '#1F5FBF',
  blueTint: '#EAF1FB',
  amber: '#8A3D00',
  amberBg: '#FFF1E0',
  amberText: '#5C2900',
  green: '#1B6E3C',
  orange: '#B45309',
  white: '#FFFFFF',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 3, 2026" */
export function formatDate(ms: number): string {
  const d = new Date(ms);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/** "Dec 3" */
export function formatShortDate(ms: number): string {
  const d = new Date(ms);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** "Dec 3, 2026 14:05" */
export function formatDateTime(ms: number): string {
  const d = new Date(ms);
  return `${formatDate(ms)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
