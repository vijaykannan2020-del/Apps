import { requireOptionalNativeModule, type EventSubscription } from 'expo';

type Events = {
  /** off · listening (waiting for the wake phrase) · wake (taking your sentence) · speaking */
  onState: (e: { state: string }) => void;
  onPartial: (e: { text: string }) => void;
  onUtterance: (e: { text: string }) => void;
  onSpeakDone: () => void;
};

interface VJEngineNative {
  requestPermission(): Promise<boolean>;
  start(wakeWords: string[]): void;
  stop(): void;
  listenNow(): void;
  speak(text: string): void;
  stopSpeaking(): void;
  isRunning(): boolean;
  micName(): string;
  /** registered · registering · available · unavailable */
  glassesStatus(): Promise<string>;
  /** Opens the Meta AI app to connect VJ to the glasses. */
  connectGlasses(): Promise<void>;
  handleUrl(url: string): Promise<void>;
  /** One photo from the glasses camera as a data: URL (JPEG). Rejects with a sentence that can be read aloud. */
  takePhoto(): Promise<string>;
  addListener<K extends keyof Events>(name: K, cb: Events[K]): EventSubscription;
}

// null if the native part is missing, so the app can show an error instead of a black screen.
export default requireOptionalNativeModule<VJEngineNative>('VJEngine');
