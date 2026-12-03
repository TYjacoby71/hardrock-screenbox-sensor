/**
 * The one place the app name and logo come from.
 * The name and logo are undecided, so change them in brand.json only.
 * app.config.js reads the same file for the store name and bundle id.
 */
import brandJson from './brand.json';

export const brand = brandJson as {
  appName: string;
  slug: string;
  bundleId: string;
  /** File name inside assets/, or null until a logo exists. */
  logoFile: string | null;
  /** Optional line printed at the bottom of every PDF page. */
  reportFooter: string;
  /** Bluetooth names starting with this are offered as sensors. */
  sensorNamePrefix: string;
};
