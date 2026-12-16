// The first screen: Today, Chats, Feed and Life in Apple's own tab bar (Liquid Glass, shrinks while you scroll), with
// "Tell me" as the separate round button beside it. The assistant belongs to the server's owner: anyone else signed in to
// Inbox keeps the chat screen they had.
import { ReactNode, useState } from 'react';
import { View, Text, Pressable, Platform } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tabs } from 'react-native-screens';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Deck, waitingRooms } from '@/components/Deck';
import { ChatList } from '@/components/ChatList';
import { Glass } from '@/components/Glass';
import { setListTab, useLayout } from '@/lib/layout';
import { useStore, useTheme } from '@/lib/theme';
import { HomeTab, setAsking, setHomeTab, takeBack, useAssist } from './store';
import { IconName, isLate, Me } from './bits';
import { useAssistSync } from './sync';
import { Today } from './Today';
import { Feed } from './Feed';
import { Life } from './Life';
import { Guard } from './Guard';

const TABS: { k: HomeTab; label: string; sf: string; on: string; ion: IconName }[] = [
  { k: 'today', label: 'Today', sf: 'sun.max', on: 'sun.max.fill', ion: 'sunny-outline' }, { k: 'chats', label: 'Chats', sf: 'bubble.left.and.bubble.right', on: 'bubble.left.and.bubble.right.fill', ion: 'chatbubbles-outline' },
  { k: 'feed', label: 'Feed', sf: 'newspaper', on: 'newspaper.fill', ion: 'newspaper-outline' }, { k: 'life', label: 'Life', sf: 'heart', on: 'heart.fill', ion: 'heart-outline' }];
const tell = () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); setAsking(true); };

function Chats() { const { tab } = useLayout(); return <ChatList tab={tab} onTab={setListTab} home={<Me />} />; }
const SCREEN: Record<HomeTab, () => ReactNode> = { today: () => <Guard><Today /></Guard>, chats: () => <Guard><Chats /></Guard>, feed: () => <Guard><Feed /></Guard>, life: () => <Guard><Life /></Guard> };

/** "Done: Swimming class. Undo" for a few seconds, so nothing ever just disappears. */
function Undo() {
  const { undo } = useAssist(), t = useTheme(), ins = useSafeAreaInsets(); if (!undo) return null;
  return (
    <Animated.View key={undo.id} entering={FadeInDown.springify().damping(18)} exiting={FadeOutDown.duration(180)} pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: ins.bottom + (Platform.OS === 'ios' ? 62 : 84), alignItems: 'center' }}>
      <Glass style={{ borderRadius: 26, maxWidth: 480, width: '100%' }}><View style={{ backgroundColor: t.dark ? 'rgba(43,50,78,0.92)' : 'rgba(255,255,255,0.9)', borderRadius: 26, flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 6, minHeight: 52 }}>
        <Text numberOfLines={1} accessibilityLiveRegion="polite" style={{ flex: 1, color: t.ink, fontSize: 15 }}>{undo.text}</Text>
        <Pressable onPress={() => { takeBack()?.catch(() => {}); }} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' }}><Text style={{ color: t.accent, fontSize: 16, fontWeight: '700' }}>Undo</Text></Pressable>
      </View></Glass>
    </Animated.View>
  );
}

export function Home() {
  const { phase, tab, data } = useAssist(); useStore(); const { single } = useLayout(); const t = useTheme(), ins = useSafeAreaInsets();
  const [prov, setProv] = useState(0), [seen, setSeen] = useState<HomeTab[]>([tab]);
  if (!seen.includes(tab)) setSeen([...seen, tab]); // a tab you have opened stays as you left it
  useAssistSync(phase === 'ok');
  if (phase === 'no') return <Deck wide={!single} />;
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
