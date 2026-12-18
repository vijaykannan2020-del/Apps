// The first screen: Today, Chats, Feed and Life in Apple's own tab bar (Liquid Glass, shrinks while you scroll), with
// "Tell me" as the separate round button beside it. The assistant belongs to the server's owner: anyone else signed in to
// Inbox keeps the chat screen they had.
import { ReactNode, useEffect, useState } from 'react';
import { AppState, View, Text, Pressable, Platform } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { SPRING } from './Grow';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tabs } from 'react-native-screens';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Deck, waitingRooms } from '@/components/Deck';
import { ChatList } from '@/components/ChatList';
import { ChatView } from '@/components/ChatView';
import { onShowChats, openAsk, setListTab, useLayout, useSides, useWide } from '@/lib/layout';
import { S } from '@/lib/matrix';
import { useStore, useTheme } from '@/lib/theme';
import { HomeTab, setHomeTab, takeBack, dropUndo, useAssist } from './store';
import { DeskPage } from './Desk';
import { IconName, isLate, Me } from './bits';
import { useAssistSync } from './sync';
import { Today } from './Today';
import { Feed } from './Feed';
import { Life } from './Life';
import { Guard } from './Guard';
import { syncWatch } from './live';

const TABS: { k: HomeTab; label: string; sf: string; on: string; ion: IconName }[] = [
  { k: 'today', label: 'Today', sf: 'sun.max', on: 'sun.max.fill', ion: 'sunny-outline' }, { k: 'chats', label: 'Chats', sf: 'bubble.left.and.bubble.right', on: 'bubble.left.and.bubble.right.fill', ion: 'chatbubbles-outline' },
  { k: 'feed', label: 'Feed', sf: 'newspaper', on: 'newspaper.fill', ion: 'newspaper-outline' }, { k: 'rec', label: 'Recordings', sf: 'waveform', on: 'waveform', ion: 'mic-outline' }]; // Life is now a page behind Today: three tabs keep the bar simple
const tell = () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); openAsk(); };

/** Unfolded: the list on the left and the open chat on the right, meeting at the fold. Otherwise only the list. */
function Beside({ list }: { list: ReactNode }) {
  const wide = useWide(), t = useTheme(), side = useSides(), { current } = useLayout();
  if (!wide) return list;
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <View style={{ flex: 1 }}>{list}</View>
      <View style={{ flex: 1, borderLeftWidth: 0.5, borderLeftColor: t.line, paddingRight: side.right }}>
        {current && S.rooms.has(current) ? <ChatView key={current} id={current} /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}><Ionicons name="chatbubbles-outline" size={52} color={t.soft} /><Text style={{ color: t.soft, fontSize: 17 }}>Pick a chat</Text></View>}
      </View>
    </View>
  );
}
function Chats() { const { tab } = useLayout(); return <Beside list={<ChatList tab={tab} onTab={setListTab} home={<Me />} />} />; }
const SCREEN: Record<HomeTab, () => ReactNode> = { today: () => <Guard><Today /></Guard>, chats: () => <Guard><Chats /></Guard>, feed: () => <Guard><Feed /></Guard>, rec: () => <Guard><DeskPage tab /></Guard>, life: () => <Guard><Life /></Guard> };

/** A small dark pill drops from the top: what just happened, and Undo. Flick it up to send it away. */
function Undo() {
  const { undo } = useAssist(), t = useTheme(), ins = useSafeAreaInsets(), side = useSides(), y = useSharedValue(0);
  const flick = Gesture.Pan().onChange(e => { y.value = Math.min(10, e.translationY); }).onEnd(e => { if (e.translationY < -14) scheduleOnRN(dropUndo); y.value = withSpring(0, SPRING); }), move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  if (!undo) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 16 + side.left, right: 16 + side.right, top: Math.max(8, ins.top - 4), alignItems: 'center' }}>
      <Animated.View key={undo.id} entering={ZoomIn.springify().damping(17).stiffness(230)} exiting={ZoomOut.duration(200)}><GestureDetector gesture={flick}><Animated.View style={[{ maxWidth: 420, flexDirection: 'row', alignItems: 'center', borderRadius: 28, backgroundColor: t.dark ? '#2B2F38' : '#0B0B0D', paddingLeft: 12, paddingRight: 6, minHeight: 56, gap: 12 }, move]}>
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: '#FF7A52', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={undo.text.startsWith('Done') ? 'checkmark' : 'remove'} size={19} color="#1F0A03" /></View>
        <Text numberOfLines={1} accessibilityLiveRegion="polite" style={{ flexShrink: 1, color: '#FFFFFF', fontSize: 15, fontWeight: '600' }}>{undo.text.replace(/^Done: /, '')}</Text>
        <Pressable onPress={() => { Haptics.selectionAsync().catch(() => {}); takeBack()?.catch(() => {}); }} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' }}><Text style={{ color: '#FF9A7A', fontSize: 15, fontWeight: '700' }}>Undo</Text></Pressable>
      </Animated.View></GestureDetector></Animated.View>
    </View>
  );
}

export function Home() {
  const { phase, tab, data } = useAssist(); useStore(); const wide = useWide(), t = useTheme(), ins = useSafeAreaInsets();
  const [prov, setProv] = useState(0), [seen, setSeen] = useState<HomeTab[]>([tab]);
  if (!seen.includes(tab)) setSeen([...seen, tab]); // a tab you have opened stays as you left it
  useAssistSync(phase === 'ok');
  useEffect(() => onShowChats(() => setHomeTab('chats')), []);
  useEffect(() => { syncWatch(); const sub = AppState.addEventListener('change', st => { if (st === 'active') syncWatch(); }); return () => sub.remove(); }, []); // Inbox on Apple Watch signs in through the phone, every time Inbox comes back
  if (phase === 'no') return <Beside list={<Deck wide={wide} />} />;
  const waiting = waitingRooms('all').length, late = (data?.tasks || []).filter(isLate).length, badge = (k: HomeTab) => { const n = k === 'chats' ? waiting : k === 'today' ? late : 0; return n ? (n > 99 ? '99+' : String(n)) : undefined; };
  if (Platform.OS === 'ios') return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Tabs.Host navStateRequest={{ selectedScreenKey: tab, baseProvenance: prov }} colorScheme={t.dark ? 'dark' : 'light'} nativeContainerStyle={{ backgroundColor: t.bg }}
        onTabSelected={e => { const s = e.nativeEvent; setProv(s.provenance); if (s.actionOrigin !== 'programmatic-js' && TABS.some(x => x.k === s.selectedScreenKey)) setHomeTab(s.selectedScreenKey as HomeTab); }}
        onTabSelectionPrevented={e => { if (e.nativeEvent.preventedScreenKey === 'tell') tell(); }}
        ios={{ tabBarTintColor: t.accent, tabBarMinimizeBehavior: 'onScrollDown', tabBarControllerMode: 'tabBar', prominentScreenKey: 'tell' }}>
        {TABS.map(x => (
          <Tabs.Screen key={x.k} screenKey={x.k} title={x.label} badgeValue={badge(x.k)} style={{ backgroundColor: t.bg }} ios={{ icon: { type: 'sfSymbol', name: x.sf as any }, selectedIcon: { type: 'sfSymbol', name: x.on as any }, overrideScrollViewContentInsetAdjustmentBehavior: false }}>
            <SafeAreaProvider><View style={{ flex: 1, backgroundColor: t.bg }}>{seen.includes(x.k) ? SCREEN[x.k]() : null}</View></SafeAreaProvider>
          </Tabs.Screen>
        ))}
        <Tabs.Screen screenKey="tell" title="Tell me" preventNativeSelection tabBarItemAccessibilityLabel="Tell me anything" ios={{ icon: { type: 'sfSymbol', name: 'mic.fill' as any }, selectedIcon: { type: 'sfSymbol', name: 'mic.fill' as any } }}><View /></Tabs.Screen>
      </Tabs.Host>
      <Undo />
    </View>
  );
  // Web preview and Android: the same five buttons, drawn by us.
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {TABS.filter(x => seen.includes(x.k)).map(x => <View key={x.k} style={{ flex: 1, display: tab === x.k ? 'flex' : 'none' }}>{SCREEN[x.k]()}</View>)}
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderTopWidth: 0.5, borderTopColor: t.line, padding: 6, paddingBottom: Math.max(ins.bottom, 8) }}>
        {TABS.map(x => <Pressable key={x.k} onPress={() => setHomeTab(x.k)} accessibilityRole="tab" accessibilityLabel={x.label} accessibilityState={{ selected: tab === x.k }} style={{ flex: 1, height: 52, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={x.ion} size={23} color={tab === x.k ? t.accent : t.soft} /><Text style={{ color: tab === x.k ? t.accent : t.soft, fontSize: 12 }}>{x.label}{badge(x.k) ? ' ' + badge(x.k) : ''}</Text></Pressable>)}
        <Pressable onPress={tell} accessibilityRole="button" accessibilityLabel="Tell me anything" style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="mic" size={24} color={t.accentInk} /></Pressable>
      </View>
      <Undo />
    </View>
  );
}
