import { requireNativeModule, type EventSubscription } from 'expo';

type Events = { onToggle: () => void };

interface SayItEngineNative {
  requestPermission(): Promise<boolean>;
  prepare(): Promise<boolean>;
  start(): void;
  level(): number;
  stopAndTranscribe(): Promise<string>;
  cancel(): void;
  consumePending(): boolean;
  addListener<K extends keyof Events>(name: K, cb: Events[K]): EventSubscription;
}

export default requireNativeModule<SayItEngineNative>('SayItEngine');
