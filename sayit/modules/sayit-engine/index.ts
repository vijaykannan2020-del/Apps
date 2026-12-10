import { requireOptionalNativeModule, type EventSubscription } from 'expo';

type Events = {
  onToggle: () => void;
  /** Background dictation (shortcut without opening the app): listening · working · copied · empty · failed */
  onBackground: (e: { phase: string; text: string }) => void;
};

interface SayItEngineNative {
  requestPermission(): Promise<boolean>;
  prepare(): Promise<boolean>;
  start(): void;
  level(): number;
  stopAndTranscribe(): Promise<string>;
  cancel(): void;
  consumePending(): boolean;
  getLanguage(): string;
  setLanguage(lang: string): void;
  downloadProgress(): number;
  isBackgroundRecording(): boolean;
  stopBackground(): void;
  setAutoStop(on: boolean): void;
  takeClips(): { text: string; at: number }[];
  addListener<K extends keyof Events>(name: K, cb: Events[K]): EventSubscription;
}

// null if the native part is missing, so the app can show an error instead of a black screen.
export default requireOptionalNativeModule<SayItEngineNative>('SayItEngine');
