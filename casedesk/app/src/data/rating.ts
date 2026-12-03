// App Store rating prompt, the iOS way (Apple's own stars + optional written review). Asked twice at most:
// (1) once the profile is set up, on the next day the app is opened (not right after setup — owner, Dec
// 2026; the usual pattern: ask on a later visit, never in the middle of a task), and (2) 30+ days later once the app has
// clearly been useful (3+ documents, opened on 4+ days). iOS itself shows it at most 3 times a year. Builds made before the module
// was added (TestFlight build 10 and older) don't have it: the native module is checked first and the
// JS package is only loaded when it exists, so those builds simply never ask.
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { ratingStep } from '../core/ratingStep';

type Fam = {
  docs: unknown[];
  people?: unknown[];
  settings: { openDays?: string[]; ratingAskedAt?: string; ratingAsked2At?: string; setupDone?: boolean };
  actions: { updateSettings: (s: Record<string, unknown>) => Promise<unknown> | unknown };
};

export async function noteOpenAndMaybeAsk(f: Fam, today: string): Promise<void> {
  const days = f.settings.openDays ?? [];
  const next = days.includes(today) ? days : [...days, today].slice(-10);
  if (next !== days) await f.actions.updateSettings({ openDays: next });
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return; // Android: Play in-app review
  const which = ratingStep({ setupDone: !!f.settings.setupDone, people: f.people?.length ?? 0, docs: f.docs.length, openDays: next.length, askedAt: f.settings.ratingAskedAt, asked2At: f.settings.ratingAsked2At, today });
  if (!which) return;
  if (!requireOptionalNativeModule('ExpoStoreReview')) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const SR = require('expo-store-review') as { isAvailableAsync: () => Promise<boolean>; requestReview: () => Promise<void> };
    if (!(await SR.isAvailableAsync())) return;
    await f.actions.updateSettings(which === 1 ? { ratingAskedAt: today } : { ratingAsked2At: today });
    await SR.requestReview();
  } catch { /* never block the app over a rating prompt */ }
}

export { ratingStep } from '../core/ratingStep';
