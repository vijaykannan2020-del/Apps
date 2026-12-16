// News with photos, no end to the scroll. What you open, read to the end, or mark "less" changes the mix.
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, FlatList, ScrollView, RefreshControl, Linking, ActivityIndicator, Share } from 'react-native';
import { Image } from 'expo-image';
import * as Web from 'expo-web-browser';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, FONT_TITLE, Theme } from '@/lib/theme';
import { call, errText, Story, Topic } from './store';
import { ago, Btn, Card, Chip, Head, Note, TOPIC, topicColor } from './bits';

const ON_X: Record<Topic | 'all', string> = { all: '(H1B OR USCIS OR "Team India" OR Kollywood)', immigration: '(H1B OR USCIS OR "L-1 visa")', cricket: '("Team India" OR IPL OR BCCI)', movies: '(Kollywood OR "Tamil cinema")', politics: '("Tamil Nadu" politics)' };
function Item({ s, t, onOpen, onAct }: { s: Story; t: Theme; onOpen: () => void; onAct: (a: 'more' | 'less') => void }) {
  const [broken, setBroken] = useState(false), [said, setSaid] = useState('');
  return (
    <Card style={{ marginHorizontal: 16, marginBottom: 14 }}>
      <Pressable onPress={onOpen} accessibilityRole="link" accessibilityLabel={`${s.title}. ${s.source}`}>
        {!!s.img && !broken && <Image source={s.img} onError={() => setBroken(true)} recyclingKey={s.id} style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: t.fill }} contentFit="cover" transition={150} />}
        <View style={{ padding: 16, paddingBottom: 6, gap: 6 }}>
          <Text style={{ color: topicColor(s.topic, t.dark), fontSize: 14, fontWeight: '600' }}>{TOPIC[s.topic]}</Text>
          <Text style={{ color: s.opened ? t.soft : t.ink, fontFamily: FONT_TITLE, fontSize: 19, lineHeight: 25 }}>{s.title}</Text>
          {!!s.brief?.means ? <Text style={{ color: t.ink, fontSize: 15, lineHeight: 22 }}><Text style={{ fontWeight: '700' }}>For you: </Text>{s.brief.means}{s.brief.act ? ' ' + s.brief.act : ''}</Text> : !!s.sum && <Text numberOfLines={3} style={{ color: t.soft, fontSize: 15, lineHeight: 21 }}>{s.sum}</Text>}
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 6, paddingBottom: 6 }}>
        <Text numberOfLines={1} style={{ flex: 1, color: t.soft, fontSize: 13 }}>{said || `${s.source} · ${ago(s.at)}${s.more ? ` · ${s.more} more on this` : ''}`}</Text>
        {([['more', 'add', 'More like this'], ['less', 'remove', 'Less like this']] as const).map(([a, i, l]) => <Pressable key={a} onPress={() => { Haptics.selectionAsync().catch(() => {}); setSaid(a === 'more' ? 'You will see more like this' : 'You will see less like this'); onAct(a); }} accessibilityRole="button" accessibilityLabel={l} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={i} size={22} color={t.soft} /></Pressable>)}
        <Pressable onPress={() => Share.share({ url: s.link, message: s.title }).catch(() => {})} accessibilityRole="button" accessibilityLabel="Share" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="share-outline" size={19} color={t.soft} /></Pressable>
      </View>
    </Card>
  );
}
let kept: { topic: Topic | 'all'; items: Story[]; end: boolean; at: number } | null = null; // so changing tabs keeps your place
export function Feed() {
  const t = useTheme(); const [topic, setTopic] = useState<Topic | 'all'>(kept?.topic || 'all'), [items, setItems] = useState<Story[]>(kept?.items || []), [end, setEnd] = useState(kept?.end || false), [busy, setBusy] = useState(false), [pull, setPull] = useState(false), [err, setErr] = useState('');
  const turn = useRef(0), loading = useRef(false), top = useRef<FlatList<Story>>(null);
  const load = useCallback(async (k: Topic | 'all', from: Story[]) => {
    const me = ++turn.current; loading.current = true; setBusy(true); setErr('');
    try {
      const r = await call<{ items: Story[]; end: boolean }>(`/feed?skip=${from.length}${k === 'all' ? '' : '&topic=' + k}`); if (me !== turn.current) return;
      const seen = new Set(from.map(x => x.id)), next = [...from, ...r.items.filter(x => !seen.has(x.id))]; const e = r.end || !r.items.length; setItems(next); setEnd(e); kept = { topic: k, items: next, end: e, at: Date.now() };
    } catch (e) { if (me === turn.current) setErr(errText(e)); }
    if (me === turn.current) { loading.current = false; setBusy(false); setPull(false); }
  }, []);
  useEffect(() => { if (!kept || Date.now() - kept.at > 20 * 60e3) load(topic, []); }, []);
  const pick = (k: Topic | 'all') => { setTopic(k); setItems([]); setEnd(false); top.current?.scrollToOffset({ offset: 0, animated: false }); load(k, []); };
  const signal = (id: string, act: string) => { call('/feed/signal', { id, act }).catch(() => {}); };
  const open = async (s: Story) => {
    signal(s.id, 'open'); setItems(a => a.map(x => (x.id === s.id ? { ...x, opened: true } : x))); const at = Date.now();
    try { await Web.openBrowserAsync(s.link, { controlsColor: t.accent, dismissButtonStyle: 'close' }); if (Date.now() - at > 20e3) signal(s.id, 'read'); } catch { Linking.openURL(s.link).catch(() => {}); }
  };
  return (
    <View style={{ flex: 1 }}>
      <Head title="Feed" />
      <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8, gap: 8 }}>
        <Chip label="For you" on={topic === 'all'} onPress={() => pick('all')} />
        {(Object.keys(TOPIC) as Topic[]).map(k => <Chip key={k} label={TOPIC[k]} on={topic === k} onPress={() => pick(k)} />)}
        <Chip label="On X" onPress={() => Linking.openURL(`https://x.com/search?q=${encodeURIComponent(ON_X[topic])}&f=top`).catch(() => {})} />
      </ScrollView></View>
      <FlatList ref={top} data={items} keyExtractor={s => s.id} renderItem={({ item }) => <Item s={item} t={t} onOpen={() => open(item)} onAct={a => signal(item.id, a)} />}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 24 }} showsVerticalScrollIndicator={false} onEndReachedThreshold={1.5} onEndReached={() => { if (!loading.current && !end && !err && items.length) load(topic, items); }}
        refreshControl={<RefreshControl refreshing={pull} tintColor={t.soft} onRefresh={async () => { setPull(true); await call('/feed/refresh', {}).catch(() => {}); load(topic, []); }} />}
        ListFooterComponent={err ? <View style={{ padding: 20, gap: 12, alignItems: 'center' }}><Text style={{ color: t.soft, fontSize: 15, textAlign: 'center' }}>{err}</Text><Btn label="Try again" onPress={() => load(topic, items)} /></View> : busy && !pull ? <ActivityIndicator style={{ margin: 24 }} color={t.soft} /> : end && items.length ? <Text style={{ color: t.soft, textAlign: 'center', padding: 20, fontSize: 14 }}>That is all for now</Text> : undefined}
        ListEmptyComponent={!busy && !err ? <Card style={{ margin: 16 }}><Note t={t} text="No stories yet. Pull down to look again." /></Card> : undefined} />
    </View>
  );
}
