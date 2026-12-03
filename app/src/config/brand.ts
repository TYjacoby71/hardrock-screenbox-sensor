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
  /**
   * Sending finished reports to a back office. Off in the shipped app until an
   * endpoint is set and `enabled` is turned on in a build. See src/sync/.
   */
  sync: {
    /** Master switch, set at build time. Nothing is sent while false. */
    enabled: boolean;
    /** HTTPS URL that accepts a POSTed report. Empty means not set up. */
    endpoint: string;
    /** Shown to the technician, e.g. "the office" or your company name. */
    label: string;
    /** Extra request headers, e.g. an API key the receiver checks. No real secrets in source control. */
    headers: Record<string, string>;
    /** Whether the raw samples go up too. Larger uploads; lets analysis be re-run later. */
    includeRawCaptures: boolean;
  };
};
