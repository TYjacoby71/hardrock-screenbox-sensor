/**
 * The build-time answer to "should this app send reports out?" — kept separate
 * so the storage layer can read it without pulling in the sender.
 *
 * Shipped off. To turn it on in a build: set sync.enabled true and a real
 * sync.endpoint in src/config/brand.json, then rebuild for the stores.
 */
import { brand } from '../config/brand';

export const SYNC = brand.sync;

/** True only when a build has both switched sending on and given it somewhere to send. */
export function isSyncConfigured(): boolean {
  return !!SYNC.enabled && /^https:\/\//i.test(SYNC.endpoint.trim());
}
