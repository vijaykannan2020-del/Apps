// The rest of your life in one place: the week ahead, the kids, movies and trips, home and bills.
import { ReactNode, useState } from 'react';
import { View, Text, RefreshControl } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { Flow, Press } from './motion';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { useSides } from '@/lib/layout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Area, Ev, Person, refresh, setAsking, Task, useAssist } from './store';
import { addDays, Btn, Card, dayName, dayStart, Head, Note, Title, TopFade } from './bits';
import { slots, SlotRow, TaskRow } from './Today';
import { TaskSheet } from './TaskSheet';
import { EventSheet } from './EventSheet';
import { History } from './History';

const PARTS: [string, Area[], string][] = [['Movies and trips', ['movie', 'travel'], 'Tickets and trips show here.'], ['Home and bills', ['home'], 'Bills and things for the house show here.']];
const TONE = [['#E7F0FF', '#17294A', '#1D4FB8', '#9CC1FF'], ['#FFE9F1', '#42182A', '#B02563', '#FFA9C9'], ['#E6F7EC', '#12331F', '#0C7240', '#8FE0B0'], ['#FFF1DC', '#3D2A0C', '#9A5A00', '#FFCB80']];
/** One card for each child, always there, also when nothing is due. Tap it and it opens in place. */
function Child({ p, i, tasks, open, onToggle, row }: { p: Person; i: number; tasks: Task[]; open: boolean; onToggle: () => void; row: (a: Task[]) => ReactNode }) {
  const t = useTheme(), c = TONE[i % TONE.length], bg = t.dark ? c[1] : c[0], fg = t.dark ? c[3] : c[2], next = tasks.find(x => x.status === 'open'), n = tasks.filter(x => x.status === 'open').length;
  const about = p.notes.filter(x => !/^emails|^letters/i.test(x)).slice(0, 2).join(' · ');
  return (
    <Flow i={i} style={{ backgroundColor: bg, borderRadius: 28, overflow: 'hidden', marginBottom: 12 }}>
      <Press onPress={() => { Haptics.selectionAsync().catch(() => {}); onToggle(); }} deep={0.985} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: fg, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: bg, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 23 }}>{p.name[0]}</Text></View>
        <View style={{ flex: 1 }}><Text style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 21 }}>{p.name}</Text><Text numberOfLines={open ? 3 : 2} style={{ color: t.ink, opacity: 0.75, fontSize: 15, lineHeight: 20 }}>{open ? about || 'I am still learning about school and classes' : next ? next.title.replace(new RegExp('^' + p.name + ': ?', 'i'), '').replace(/^./, x => x.toUpperCase()) : 'Nothing coming up'}</Text></View>
        {n > 0 && !open && <Text style={{ color: fg, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 26 }}>{n}</Text>}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={fg} />
      </Press>
      {open && <Flow style={{ marginHorizontal: 8, marginBottom: 8, borderRadius: 22, overflow: 'hidden', backgroundColor: t.surface }}>{tasks.length ? row(tasks) : <Note t={t} text={`Nothing coming up for ${p.name}. New school emails show here by themselves.`} />}</Flow>}
    </Flow>
  );
}
export function Life() {
  const { data } = useAssist(); const t = useTheme(); const ins = useSafeAreaInsets(), side = useSides(); const [who, setWho] = useState<string | null>(null), [open, setOpen] = useState<string | null>(null), [ev, setEv] = useState<Ev | null>(null), [hist, setHist] = useState(false), [pull, setPull] = useState(false);
  const all = data?.tasks || [], tasks = all.filter(x => x.status === 'open'), start = dayStart();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i + 1)).map(d => ({ d, s: slots(d, data?.events || [], tasks, t.dark) })).filter(x => x.s.length);
  const kids = (data?.people || []).filter(p => p.role === 'child'), live = (x: Task) => x.status === 'open' || x.status === 'done', sort = (a: Task[]) => a.sort((p, q) => Number(p.status !== 'open') - Number(q.status !== 'open') || (p.due || 9e15) - (q.due || 9e15));
  const names = (x: Task, p: Person) => new RegExp(`(^|[^\\p{L}])${p.name}([^\\p{L}]|$)`, 'iu').test(`${x.who || ''} ${x.title}`), of = (p: Person) => sort(all.filter(x => live(x) && names(x, p))), loose = sort(all.filter(x => live(x) && x.area === 'kids' && !kids.some(p => names(x, p))));
  const row = (a: Task[]) => a.map((x, i) => <Flow key={x.id} i={i}><TaskRow x={x} last={i === a.length - 1} onOpen={() => setOpen(x.id)} /></Flow>);
  const y = useSharedValue(0), onScroll = useAnimatedScrollHandler(e => { y.value = e.contentOffset.y; });
  return (
    <View style={{ flex: 1 }}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} refreshControl={<RefreshControl refreshing={pull} tintColor={t.soft} onRefresh={async () => { setPull(true); await refresh(); setPull(false); }} />} contentContainerStyle={{ paddingLeft: 16 + side.left, paddingRight: 16 + side.right, paddingBottom: ins.bottom + 28 }} showsVerticalScrollIndicator={false}>
        <Head title="Life" />
        {(kids.length > 0 || loose.length > 0) && <Title>Children</Title>}
        {kids.map((p, i) => <Child key={p.name} p={p} i={i} tasks={of(p)} open={who === p.name} onToggle={() => setWho(who === p.name ? null : p.name)} row={row} />)}
        {loose.length > 0 && <Flow><Card>{row(loose)}</Card></Flow>}
        <Title>The week ahead</Title>
        {days.length ? days.map(({ d, s }, k) => (
          <Flow key={d} i={k} style={{ marginBottom: 12 }}>
            <Text style={{ color: t.soft, fontSize: 15, fontWeight: '600', marginBottom: 6, marginLeft: 2 }}>{dayName(d)}</Text>
            <Card>{s.map((x, i) => <SlotRow key={x.key} s={x} last={i === s.length - 1} onOpen={x.task ? () => setOpen(x.task!.id) : x.ev ? () => setEv(x.ev!) : undefined} />)}</Card>
          </Flow>
        )) : <Card><Note t={t} text="Nothing planned for the next seven days." /></Card>}
        {PARTS.map(([name, areas, none]) => { const a = all.filter(x => areas.includes(x.area) && (x.status === 'open' || x.status === 'done')).sort((p, q) => Number(p.status !== 'open') - Number(q.status !== 'open') || (p.due || 9e15) - (q.due || 9e15)); return <View key={name}><Title>{name}</Title><Card>{a.length ? row(a) : <Note t={t} text={none} />}</Card></View>; })}
        <Btn style={{ marginTop: 22 }} icon="add" label="Add something" onPress={() => setAsking(true)} />
        <Btn style={{ marginTop: 10 }} icon="time-outline" label="History" onPress={() => setHist(true)} />
      </Animated.ScrollView>
      <TopFade y={y} />
      <EventSheet ev={ev} onClose={() => setEv(null)} />
      <History visible={hist} onClose={() => setHist(false)} />
      <TaskSheet id={open} onClose={() => setOpen(null)} />
    </View>
  );
}
