// News with photos, no end to the scroll. What you open, read to the end, or mark "less" changes the mix.
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, FlatList, ScrollView, RefreshControl, Linking, ActivityIndicator, Share, AppState, Alert } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInUp, FadeOutUp, useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Press } from './motion';
import { openStory, useSides, useWide } from '@/lib/layout';
import { FloatMenu } from './FloatMenu';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, FONT_TITLE, Theme } from '@/lib/theme';
import { canFollow, follow, following, unfollow } from './live';
import { call, errText, Story, Topic, useAssist } from './store';
import { ago, Btn, Card, Chip, Head, Note, TOPIC, topicColor, topicsOn, TopFade } from './bits';

const ON_X: Record<string, string> = { ai: '(AI OR OpenAI OR Anthropic OR Gemini)', tech: '(Apple OR iPhone OR tech)', all: '(H1B OR USCIS OR "Team India" OR Kollywood)', immigration: '(H1B OR USCIS OR "L-1 visa")', cricket: '("Team India" OR IPL OR BCCI)', movies: '(Kollywood OR "Tamil cinema")', politics: '("Tamil Nadu" politics)' };
const meta = (s: Story) => `${s.source} · ${ago(s.at)}${s.more ? ` · ${s.more} more` : ''}`;
/** Three shapes, so the page has a rhythm: a big lead, a photo card, and a short row. */
function Item({ s, t, i, tile, onOpen, onAct }: { tile?: boolean; s: Story; t: Theme; i: number; onOpen: () => void; onAct: (a: 'more' | 'less') => void }) {
  const [broken, setBroken] = useState(false), [said, setSaid] = useState(''); const photo = !!s.img && !broken, shape = tile ? 'card' : !photo || s.brief?.means ? (photo ? 'card' : 'row') : i % 5 === 0 ? 'lead' : i % 5 === 2 ? 'card' : 'row';
  const items = [{ title: 'More like this', icon: 'plus.circle', run: () => { setSaid('You will see more like this'); onAct('more'); } }, { title: 'Less like this', icon: 'minus.circle', run: () => { setSaid('You will see less like this'); onAct('less'); } }, { title: 'Share', icon: 'square.and.arrow.up', run: () => { Share.share({ url: s.link, message: s.title }).catch(() => {}); } }, { title: 'Search on X', icon: 'magnifyingglass', run: () => { Linking.openURL('https://x.com/search?q=' + encodeURIComponent(s.title.split(' ').slice(0, 7).join(' '))).catch(() => {}); } }];
  const more = (c: string) => <FloatMenu label="More or less like this, share" items={items}><View style={{ width: 44, height: 40, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="ellipsis-horizontal" size={20} color={c} /></View></FloatMenu>;
  const topic = <Text style={{ color: topicColor(s.topic, t.dark), fontSize: 14, fontWeight: '700' }}>{TOPIC[s.topic]}</Text>, img = (style: object) => <Image source={s.img} onError={() => setBroken(true)} recyclingKey={s.id} style={[{ backgroundColor: t.fill }, style]} contentFit="cover" transition={260} />;
  const p = { onPress: onOpen, accessibilityRole: 'button' as const, accessibilityLabel: `${s.title}. ${s.source}` };
  if (shape === 'lead') { const g = 'linear-gradient(to bottom, rgba(8,11,24,0) 35%, rgba(8,11,24,0.55) 62%, rgba(8,11,24,0.92) 100%)'; return (
    <Press {...p} style={{ marginHorizontal: 16, marginBottom: 16, borderRadius: 30, overflow: 'hidden', backgroundColor: t.fill }}>
      {img({ width: '100%', aspectRatio: 0.92 })}
      <View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'flex-end', padding: 20, paddingRight: 12 }, { experimental_backgroundImage: g, backgroundImage: g } as any]}>
        <Text style={{ color: '#FFFFFF', fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 25, lineHeight: 31, marginRight: 10 }} numberOfLines={4}>{s.title}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}><Text numberOfLines={1} style={{ flex: 1, color: 'rgba(255,255,255,0.82)', fontSize: 14 }}>{said || `${TOPIC[s.topic]} · ${meta(s)}`}</Text>{more('#FFFFFF')}</View>
      </View>
    </Press>); }
  if (shape === 'row') return (
    <Press {...p} style={{ marginHorizontal: 16, marginBottom: 12, borderRadius: 24, backgroundColor: t.surface, flexDirection: 'row', padding: 14, gap: 14 }}>
      <View style={{ flex: 1, gap: 3 }}>{topic}<Text numberOfLines={photo ? 4 : 5} style={{ color: s.opened ? t.soft : t.ink, fontSize: 17, lineHeight: 23, fontWeight: '600' }}>{s.title}</Text>
        {!!s.brief?.means && <Text style={{ color: t.ink, fontSize: 15, lineHeight: 22, marginTop: 2 }}><Text style={{ fontWeight: '700' }}>For you: </Text>{s.brief.means}{s.brief.act ? ' ' + s.brief.act : ''}</Text>}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: -8 }}><Text numberOfLines={1} style={{ flex: 1, color: t.soft, fontSize: 13 }}>{said || meta(s)}</Text>{more(t.soft)}</View></View>
      {photo && img({ width: 96, height: 96, borderRadius: 18 })}
    </Press>);
  return (
    <Press {...p} style={[{ borderRadius: 26, overflow: 'hidden', backgroundColor: t.surface }, tile ? { flex: 1 } : { marginHorizontal: 16, marginBottom: 14 }]}>
      {photo && img({ width: '100%', aspectRatio: 16 / 9 })}
      <View style={{ padding: 16, paddingBottom: 6, paddingRight: 8, gap: 5 }}>{topic}
        <Text style={{ color: s.opened ? t.soft : t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 20, lineHeight: 26 }}>{s.title}</Text>
        {s.brief?.means ? <Text style={{ color: t.ink, fontSize: 15, lineHeight: 22 }}><Text style={{ fontWeight: '700' }}>For you: </Text>{s.brief.means}{s.brief.act ? ' ' + s.brief.act : ''}</Text> : !!s.sum && <Text numberOfLines={2} style={{ color: t.soft, fontSize: 15, lineHeight: 21 }}>{s.sum}</Text>}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}><Text numberOfLines={1} style={{ flex: 1, color: t.soft, fontSize: 13 }}>{said || meta(s)}</Text>{more(t.soft)}</View></View>
    </Press>);
}
export const signal = (id: string, act: string) => { call('/feed/signal', { id, act }).catch(() => {}); };
/** The story with this id from the feed on screen, and the one after it. */
export function storyAt(id: string) { const a = kept?.items || [], i = a.findIndex(x => x.id === id); return { s: i < 0 ? undefined : a[i], next: i < 0 ? undefined : a[i + 1] }; }
type Side = { name: string; score: string; bat: boolean }; type Match = { id: string; a: Side; b: Side; live: boolean; link: string };
/** Tap a score: follow it on the Lock Screen (Live Activity), stop following, or open the full page. */
function matchMenu(m: Match) {
  const on = following().includes(m.id), can = canFollow();
  const opts: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
  if (on) opts.push({ text: 'Stop showing on Lock Screen', style: 'destructive', onPress: () => { unfollow(m.id).catch(() => {}); } });
  else if (can) opts.push({ text: 'Show live on Lock Screen', onPress: () => { follow(m).catch(e => Alert.alert('Could not start', e?.message || 'Try again.')); } });
  if (m.link) opts.push({ text: 'Open full scorecard', onPress: () => { Linking.openURL(m.link).catch(() => {}); } });
  opts.push({ text: 'Cancel', style: 'cancel' });
  Alert.alert(`${m.a.name} v ${m.b.name}`, [m.a.score && `${m.a.name} ${m.a.score}`, m.b.score && `${m.b.name} ${m.b.score}`].filter(Boolean).join('\n') || 'Not started yet', opts);
}
/** Live cricket scores, the big matches only. Looks again every minute while you are on the feed. */
function Scores({ on }: { on: boolean }) {
  const t = useTheme(), [list, setList] = useState<Match[]>([]);
  useEffect(() => { if (!on) return; let alive = true; const look = () => { if (AppState.currentState === 'active') call<{ list: Match[] }>('/feed/scores').then(r => { if (alive) setList(r.list || []); }).catch(() => {}); }; look(); const h = setInterval(look, 6e4); return () => { alive = false; clearInterval(h); }; }, [on]);
  if (!list.length) return null;
  const row = (x: Side, lead: boolean) => <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text numberOfLines={1} style={{ flex: 1, color: t.ink, fontSize: 15, fontWeight: x.bat || lead ? '700' : '500' }}>{x.name}{x.bat ? '  •' : ''}</Text><Text style={{ color: x.score ? t.ink : t.soft, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{x.score || '–'}</Text></View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 10, gap: 10 }}>{list.map(m => (
      <Pressable key={m.id} onPress={() => matchMenu(m)} accessibilityRole="button" accessibilityLabel={`${m.a.name} ${m.a.score} against ${m.b.name} ${m.b.score}`} style={{ width: 236, backgroundColor: t.surface, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 12, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{m.live && <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.red }} />}<Text style={{ color: m.live ? t.red : t.soft, fontSize: 12, fontWeight: '700', letterSpacing: 0.4 }}>{m.live ? 'LIVE' : 'NOT STARTED'}</Text></View>
        {row(m.a, false)}{row(m.b, false)}
      </Pressable>))}</ScrollView>
  );
}
let kept: { topic: Topic | 'all'; items: Story[]; end: boolean; at: number; next: number } | null = null; // so changing tabs keeps your place
export function Feed() {
  const t = useTheme(); const [topic, setTopic] = useState<Topic | 'all'>(kept?.topic || 'all'), [items, setItems] = useState<Story[]>(kept?.items || []), [end, setEnd] = useState(kept?.end || false), [busy, setBusy] = useState(false), [pull, setPull] = useState(false), [err, setErr] = useState(''), [fresh, setFresh] = useState(0), [upd, setUpd] = useState(0); const ins = useSafeAreaInsets(), side = useSides(), wide = useWide(), { tab, data } = useAssist(), chips = topicsOn(data?.settings.topics); const at = useRef(kept?.next || 0);
  const turn = useRef(0), loading = useRef(false), top = useRef<FlatList<Story>>(null);
  const load = useCallback(async (k: Topic | 'all', from: Story[]) => {
    const me = ++turn.current; loading.current = true; setBusy(true); setErr('');
    try {
      const r = await call<{ items: Story[]; end: boolean; next?: number; updated?: number }>(`/feed?skip=${from.length ? at.current : 0}${k === 'all' ? '' : '&topic=' + k}`); if (me !== turn.current) return;
      at.current = r.next ?? from.length + r.items.length; if (r.updated) setUpd(r.updated); if (!from.length) setFresh(0); const seen = new Set(from.map(x => x.id)), next = [...from, ...r.items.filter(x => !seen.has(x.id))]; const e = r.end || !r.items.length; setItems(next); setEnd(e); kept = { topic: k, items: next, end: e, at: from.length ? kept?.at || Date.now() : Date.now(), next: at.current };
    } catch (e) { if (me === turn.current) setErr(errText(e)); }
    if (me === turn.current) { loading.current = false; setBusy(false); setPull(false); }
  }, []);
  useEffect(() => { if (!kept || Date.now() - kept.at > 20 * 60e3) load(topic, []); }, []);
  // While the feed is on screen, look for new stories every minute. After a long pause it starts fresh by itself.
  const on = tab === 'feed', here = useRef(0);
  useEffect(() => {
    if (!on) { here.current = Date.now(); return; } if (here.current && Date.now() - here.current > 15 * 60e3) { top.current?.scrollToOffset({ offset: 0, animated: false }); load(topic, []); }
    const look = () => { if (AppState.currentState === 'active' && kept) call<{ n: number; updated: number }>(`/feed/new?since=${kept.at}${topic === 'all' ? '' : '&topic=' + topic}`).then(r => { setFresh(r.n); setUpd(r.updated); }).catch(() => {}); };
    look(); const h = setInterval(look, 60e3); const s = AppState.addEventListener('change', look); return () => { clearInterval(h); s.remove(); };
  }, [on, topic, load]);
  const restart = () => { top.current?.scrollToOffset({ offset: 0, animated: true }); load(topic, []); };
  const pick = (k: Topic | 'all') => { setTopic(k); setItems([]); setEnd(false); top.current?.scrollToOffset({ offset: 0, animated: false }); load(k, []); };
  const y = useSharedValue(0), onScroll = useAnimatedScrollHandler(e => { y.value = e.contentOffset.y; });
  const open = (s: Story) => { signal(s.id, 'open'); setItems(a => a.map(x => (x.id === s.id ? { ...x, opened: true } : x))); openStory(s.id); };
  return (
    <View style={{ flex: 1 }}>
      <Animated.FlatList key={wide ? 'two' : 'one'} numColumns={wide ? 2 : 1} columnWrapperStyle={wide ? { gap: 14, paddingHorizontal: 16, marginBottom: 14 } : undefined} ref={top as any} data={items} keyExtractor={s => s.id} onScroll={onScroll} scrollEventThrottle={16} renderItem={({ item, index }) => <Item tile={wide} i={index} s={item} t={t} onOpen={() => open(item)} onAct={a => signal(item.id, a)} />}
        ListHeaderComponent={<View style={{ marginBottom: 8 }}>
      <View style={{ paddingHorizontal: 16 }}><Head title="Feed" sub={upd ? (Date.now() - upd < 9e4 ? "Updated just now" : `Updated ${ago(upd)} ago`) : undefined} /></View>
      <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8, gap: 8 }}>
        <Chip label="For you" on={topic === 'all'} onPress={() => pick('all')} />
        {chips.map(k => <Chip key={k} label={TOPIC[k]} on={topic === k} onPress={() => pick(k)} />)}
        <Chip label="On X" onPress={() => Linking.openURL(`https://x.com/search?q=${encodeURIComponent(ON_X[topic] || `"${TOPIC[topic] || topic}"`)}&f=top`).catch(() => {})} />
      </ScrollView></View>
      {(topic === 'all' || topic === 'cricket') && chips.includes('cricket') && <Scores on={on} />}
        </View>}
        contentContainerStyle={{ paddingLeft: side.left, paddingRight: side.right, paddingBottom: ins.bottom + 24 }} showsVerticalScrollIndicator={false} onEndReachedThreshold={1.5} onEndReached={() => { if (!loading.current && !end && !err && items.length) load(topic, items); }}
        refreshControl={<RefreshControl refreshing={pull} tintColor={t.soft} onRefresh={async () => { setPull(true); await call('/feed/refresh', {}).catch(() => {}); load(topic, []); }} />}
        ListFooterComponent={err ? <View style={{ padding: 20, gap: 12, alignItems: 'center' }}><Text style={{ color: t.soft, fontSize: 15, textAlign: 'center' }}>{err}</Text><Btn label="Try again" onPress={() => load(topic, items)} /></View> : busy && !pull ? <ActivityIndicator style={{ margin: 24 }} color={t.soft} /> : end && items.length ? <Text style={{ color: t.soft, textAlign: 'center', padding: 20, fontSize: 14 }}>That is all for now</Text> : undefined}
        ListEmptyComponent={!busy && !err ? <Card style={{ margin: 16 }}><Note t={t} text="No stories yet. Pull down to look again." /></Card> : undefined} />
      <TopFade y={y} />
      {fresh > 0 && !busy && <Animated.View entering={FadeInUp.springify().damping(16)} exiting={FadeOutUp.duration(160)} pointerEvents="box-none" style={{ position: 'absolute', top: ins.top + 8, left: side.left, right: side.right, alignItems: 'center' }}><Press onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); restart(); }} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: t.accent }}><Ionicons name="arrow-up" size={17} color={t.accentInk} /><Text style={{ color: t.accentInk, fontSize: 15, fontWeight: '700' }}>{fresh > 99 ? '99+' : fresh} new {fresh === 1 ? 'story' : 'stories'}</Text></Press></Animated.View>}
    </View>
  );
}
