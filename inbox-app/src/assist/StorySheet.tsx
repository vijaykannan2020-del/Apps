// A news story as a card: the photo, what happened and where it stands, in a few lines. No page, no adverts. The full story is
// one button away and opens in Apple's reader view, which also leaves the adverts out where the site allows it.
import { useEffect, useState } from 'react';
import { Linking, Pressable, Share, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as Web from 'expo-web-browser';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { ago, Body, Btn, TOPIC, topicColor } from './bits';
import { signal, storyAt } from './Feed';
import { Dots, Flow } from './motion';
import { call, errText } from './store';

type Digest = { full: boolean; status: string; points: string[]; means: string };
const had = new Map<string, Digest>();
export function StorySheet({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTheme(), { s, next } = storyAt(id), [d, setD] = useState<Digest | null>(had.get(id) || null), [err, setErr] = useState(''), [broken, setBroken] = useState(false), [said, setSaid] = useState(''), [turn, setTurn] = useState(0);
  useEffect(() => {
    let on = true; setD(had.get(id) || null); setErr(''); setBroken(false); setSaid(''); if (had.has(id)) return;
    call<Digest>('/feed/story?id=' + encodeURIComponent(id)).then(r => { had.set(id, r); if (on) setD(r); }).catch(e => { if (on) setErr(errText(e)); }); return () => { on = false; };
  }, [id, turn]);
  useEffect(() => { if (!d) return; const h = setTimeout(() => signal(id, 'read'), 15e3); return () => clearTimeout(h); }, [id, !!d]);
  if (!s) return <Body onClose={onClose} label="News"><Text style={{ color: t.soft, fontSize: 16 }}>This story is no longer in your feed.</Text></Body>;
  const color = topicColor(s.topic, t.dark), read = () => Web.openBrowserAsync(s.link, { readerMode: true, controlsColor: t.accent, dismissButtonStyle: 'close' }).catch(() => Linking.openURL(s.link).catch(() => {}));
  const like = (a: 'more' | 'less') => { Haptics.selectionAsync().catch(() => {}); signal(s.id, a); setSaid(a === 'more' ? 'You will see more like this' : 'You will see less like this'); }, means = d?.means || s.brief?.means;
  const link = (label: string, go: () => void) => <Pressable onPress={go} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: t.soft, fontSize: 15, fontWeight: '600' }}>{label}</Text></Pressable>;
  return (
    <Body onClose={onClose} label={`${s.source} · ${ago(s.at)} ago`}>
      {!!s.img && !broken && <Image key={s.id} source={s.img} onError={() => setBroken(true)} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 24, backgroundColor: t.fill }} contentFit="cover" transition={220} />}
      <View style={{ gap: 4 }}>
        <Text style={{ color, fontSize: 14, fontWeight: '700' }}>{TOPIC[s.topic]}</Text>
        <Text accessibilityRole="header" style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 24, lineHeight: 30 }}>{s.title}</Text>
      </View>
      {d ? <Flow key={s.id} style={{ gap: 14 }}>
        {!!d.status && <Text selectable style={{ color: t.ink, fontSize: 18, lineHeight: 26, fontWeight: '600' }}>{d.status}</Text>}
        {d.points.map((p, i) => <View key={i} style={{ flexDirection: 'row', gap: 12 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color, marginTop: 9 }} /><Text selectable style={{ flex: 1, color: t.ink, fontSize: 16, lineHeight: 24 }}>{p}</Text></View>)}
        {!d.full && <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>{d.status ? 'This site does not let me read the whole story, so this is only its short version.' : 'This site does not let me read the story. Open it to see more.'}</Text>}
      </Flow> : <>
        {!!s.sum && <Text style={{ color: t.ink, fontSize: 16, lineHeight: 24 }}>{s.sum}</Text>}
        {err ? <View style={{ gap: 10 }}><Text style={{ color: t.soft, fontSize: 15, lineHeight: 21 }}>{err}</Text><Btn label="Try again" onPress={() => setTurn(n => n + 1)} /></View> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Dots label="Reading the story" /><Text style={{ color: t.soft, fontSize: 15 }}>Reading it for you</Text></View>}
      </>}
      {!!means && <View style={{ backgroundColor: t.surface, borderRadius: 20, padding: 16, gap: 4 }}><Text style={{ color, fontSize: 14, fontWeight: '700' }}>For your work</Text><Text selectable style={{ color: t.ink, fontSize: 16, lineHeight: 23 }}>{means}</Text></View>}
      {!!next && <Btn main label="Next story" icon="arrow-forward" onPress={() => { Haptics.selectionAsync().catch(() => {}); signal(next.id, 'open'); router.setParams({ id: next.id }); }} />}
      <Btn label="Read the full story" icon="open-outline" onPress={read} />
      {said ? <Text style={{ color: t.soft, fontSize: 15, textAlign: 'center', minHeight: 44 }}>{said}</Text> : <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 26 }}>{link('More like this', () => like('more'))}{link('Less like this', () => like('less'))}{link('Share', () => { Share.share({ url: s.link, message: s.title }).catch(() => {}); })}</View>}
    </Body>
  );
}
