// The first screen: Today, Chats, Feed and Life, with "Tell me anything" in the middle of the bar.
// The assistant belongs to the server's owner. Anyone else signed in to Inbox keeps the chat screen they had.
import { ReactNode, useRef } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Deck, waitingRooms } from '@/components/Deck';
import { ChatList } from '@/components/ChatList';
import { setListTab, useLayout } from '@/lib/layout';
import { useStore, useTheme } from '@/lib/theme';
import { HomeTab, setAsking, setHomeTab, useAssist } from './store';
import { IconName, isLate, Me } from './bits';
import { useAssistSync } from './sync';
import { Today } from './Today';
import { Feed } from './Feed';
import { Life } from './Life';

const TABS: [HomeTab, string, IconName, IconName][] = [['today', 'Today', 'today', 'today-outline'], ['chats', 'Chats', 'chatbubbles', 'chatbubbles-outline'], ['feed', 'Feed', 'newspaper', 'newspaper-outline'], ['life', 'Life', 'heart', 'heart-outline']];
export function Home() {
  const { phase, tab, data } = useAssist(); useStore(); const { single, tab: net } = useLayout(); const t = useTheme(), ins = useSafeAreaInsets();
  useAssistSync(phase === 'ok');
  const seen = useRef(new Set<HomeTab>()); seen.current.add(tab); // a tab you have opened stays as you left it
  if (phase === 'no') return <Deck wide={!single} />;
  const waiting = waitingRooms('all').length, late = (data?.tasks || []).filter(isLate).length;
  const btn = ([k, label, on, off]: (typeof TABS)[number]): ReactNode => {
    const sel = tab === k, n = k === 'chats' ? waiting : k === 'today' ? late : 0;
    return (
      <Pressable key={k} onPress={() => { Haptics.selectionAsync().catch(() => {}); setHomeTab(k); }} accessibilityRole="tab" accessibilityState={{ selected: sel }} accessibilityLabel={n ? `${label}, ${n}` : label} style={{ flex: 1, height: 54, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
        <View><Ionicons name={sel ? on : off} size={23} color={sel ? t.ink : t.soft} />
          {n > 0 && <View style={{ position: 'absolute', top: -5, left: 15, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: t.accentInk, fontSize: 11, fontWeight: '700' }}>{n > 99 ? '99+' : n}</Text></View>}
        </View>
        <Text maxFontSizeMultiplier={1.2} style={{ color: sel ? t.ink : t.soft, fontSize: 12, fontWeight: sel ? '700' : '500' }}>{label}</Text>
      </Pressable>
    );
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flex: 1 }}>
        {TABS.filter(([k]) => seen.current.has(k)).map(([k]) => (
          <View key={k} style={{ flex: 1, display: tab === k ? 'flex' : 'none' }}>
            {k === 'today' ? <Today /> : k === 'feed' ? <Feed /> : k === 'life' ? <Life /> : <ChatList tab={net} onTab={x => setListTab(x)} home={<Me />} />}
          </View>
        ))}
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.bg, borderTopWidth: 0.5, borderTopColor: t.line, paddingHorizontal: 6, paddingTop: 6, paddingBottom: Math.max(ins.bottom - 8, 8) }}>
        {btn(TABS[0])}{btn(TABS[1])}
        <Pressable onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); setAsking(true); }} accessibilityRole="button" accessibilityLabel="Tell me anything" style={({ pressed }) => ({ width: 60, height: 54, borderRadius: 20, marginHorizontal: 4, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}><Ionicons name="mic" size={26} color={t.accentInk} /></Pressable>
        {btn(TABS[2])}{btn(TABS[3])}
      </View>
    </View>
  );
}
