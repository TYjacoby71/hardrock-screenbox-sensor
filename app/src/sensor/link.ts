/**
 * The thin layer under the sensor session: send command bytes, receive status
 * and data bytes. Two things implement it: the real Bluetooth link and the
 * demo sensor. Everything above this line is the same for both.
 */
export interface SensorLink {
  /** Bluetooth name, for example "SB-01". */
  readonly name: string;
  readonly isDemo: boolean;
  write(command: Uint8Array): Promise<void>;
  onStatus(listener: (bytes: Uint8Array) => void): () => void;
  onData(listener: (bytes: Uint8Array) => void): () => void;
  onDisconnect(listener: () => void): () => void;
  close(): Promise<void>;
}

export interface FoundSensor {
  id: string;
  name: string;
  /** Signal strength, when known. Closer to 0 is stronger. */
  rssi: number | null;
}
