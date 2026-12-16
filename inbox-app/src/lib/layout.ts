// How the app is put together on every iPhone, iPad and iPhone Duo pose. Apple's tab bar holds the whole window and every
// other page is a normal page of Apple's navigation stack, so iOS itself places the bars, the clock strip and the back button.
// We only decide one thing: with enough width (Duo unfolded, landscape) a screen shows two sides that meet in the middle.
import { useSyncExternalStore } from 'react';
import { Dimensions, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';

const WIDE = 700, isWide = () => { const d = Dimensions.get('window'); return d.width >= WIDE; };
export function useWide() { return useWindowDimensions().width >= WIDE; }
/** Room iOS asks us to keep free at the left and right (the Duo's clock and tab strip, a notch in landscape). */
export function useSides() { const i = useSafeAreaInsets(); return { left: i.left, right: i.right }; }

export type ListTab = 'all' | 'whatsapp' | 'instagram' | 'messenger';
let tab: ListTab = 'all', current: string | null = null, onTop: string | null = null, toChats = () => {}, ver = 0;
const subs = new Set<() => void>(), emit = () => { ver++; subs.forEach(f => f()); };
/** current: the open chat. On a wide screen it fills the right side of Chats; otherwise it is a page on top. */
export function useLayout() {
  useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => ver, () => ver);
  return { current, tab, single: !useWide() };
}
export function setListTab(t: ListTab) { if (t !== tab) { tab = t; emit(); } }
export function setCurrentChat(id: string | null) { if (id !== current) { current = id; emit(); } }
export const currentChat = () => current;
/** The home screen tells us how to switch to its Chats tab. */
export function onShowChats(f: () => void) { toChats = f; }
/** The chat page says when it is the page on top (null when it goes). */
export function setChatOnTop(id: string | null) { onTop = id; if (id) setCurrentChat(id); else if (!isWide()) setCurrentChat(null); }

const home = () => { if (router.canDismiss()) router.dismissAll(); };
/** Open a chat from anywhere: the list, a notification, a banner, family. */
export function openChat(id: string) {
  if (isWide()) { setCurrentChat(id); toChats(); home(); return; }
  const to = { pathname: '/chat/[id]' as const, params: { id } };
  if (onTop === id) return;
  if (onTop) router.replace(to); else router.push(to);
}
/** The Duo was folded or unfolded: keep the open chat, in the form that fits the new screen. */
export function refit(wide: boolean) {
  if (wide && onTop) { toChats(); home(); } else if (!wide && current && !onTop && !router.canDismiss()) router.push({ pathname: '/chat/[id]', params: { id: current } });
}
export const openDetail = (href: '/assistant' | '/accounts') => router.navigate(href);
export const openTask = (id: string) => router.push({ pathname: '/task/[id]', params: { id } });
export const openEvent = (id: string) => router.push({ pathname: '/event/[id]', params: { id } });
export const openStory = (id: string) => router.push({ pathname: '/story/[id]', params: { id } });
export const openList = (k: string) => router.push({ pathname: '/list/[k]', params: { k } });
export const openHistory = () => router.push('/history');
export const openAsk = () => router.navigate('/ask');
export const backToList = () => { setCurrentChat(null); home(); };
