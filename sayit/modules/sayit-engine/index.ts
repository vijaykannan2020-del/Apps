import { requireOptionalNativeModule, type EventSubscription } from 'expo';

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

// null if the native part is missing, so the app can show an error instead of a black screen.
export default requireOptionalNativeModule<SayItEngineNative>('SayItEngine');
