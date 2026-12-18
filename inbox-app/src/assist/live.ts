// The live cricket score on the Lock Screen and in the Dynamic Island (iOS Live Activity, targets/score).
// The phone starts it; your server then sends each new score to it by push, so Inbox does not have to be open.
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { S } from '@/lib/matrix';
import { call } from './store';

type Side = { name: string; score: string; bat: boolean };
export type LiveMatch = { id: string; a: Side; b: Side; live: boolean };
const N: any = Platform.OS === 'ios' ? requireOptionalNativeModule('InboxLive') : null;

// iOS can hand out a new token at any time: pass each one to the server.
N?.addListener?.('onToken', (e: { matchId: string; token: string }) => { call('/feed/follow', { id: e.matchId, token: e.token, sandbox: __DEV__ }).catch(() => {}); });

/** This build of Inbox has Live Activities and they are allowed in Settings. */
export const canFollow = (): boolean => { try { return !!N?.supported(); } catch { return false; } };
export const following = (): string[] => { try { return N?.following() || []; } catch { return []; } };

export async function follow(m: LiveMatch) {
  await N.start(m.id, { aName: m.a.name, aScore: m.a.score, aBat: m.a.bat, bName: m.b.name, bScore: m.b.score, bBat: m.b.bat, live: m.live, note: '' });
}
export async function unfollow(id: string) {
  await N?.stop(id); await call('/feed/unfollow', { id }).catch(() => {});
}

/** Give Inbox on Apple Watch your server and sign-in (it has no keyboard to sign in itself). */
export function syncWatch() { try { if (S.server && S.token) N?.sendToWatch?.(S.server, S.token); } catch {} }
