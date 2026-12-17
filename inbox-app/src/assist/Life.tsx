// The rest of your life in one place: the week ahead, the kids, movies and trips, home and bills.
import { ReactNode, useState } from 'react';
import { View, Text } from 'react-native';
import { Flow, Press } from './motion';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { useNamed } from './calendar';
import { openAsk, openEvent, openHistory, openTask, useWide } from '@/lib/layout';
import { Area, Person, refresh, Task, useAssist } from './store';
import { addDays, Btn, Card, dayName, dayStart, Head, Note, Title, Two } from './bits';
import { slots, SlotRow, TaskRow } from './Today';
import { useActs } from './Quick';

/** Emails often give a child's full name; in titles and in the family they go by their first name. */
const first = (p: Person) => p.name.trim().split(/\s+/)[0];
const PARTS: [string, Area[], string][] = [['Movies and trips', ['movie', 'travel'], 'Tickets and trips show here.'], ['Home and bills', ['home'], 'Bills and things for the house show here.']];
const TONE = [['#E7F0FF', '#17294A', '#1D4FB8', '#9CC1FF'], ['#FFE9F1', '#42182A', '#B02563', '#FFA9C9'], ['#E6F7EC', '#12331F', '#0C7240', '#8FE0B0'], ['#FFF1DC', '#3D2A0C', '#9A5A00', '#FFCB80']];
/** One card for each child, always there, also when nothing is due. Tap it and it opens in place. */
function Child({ p, i, tasks, open, onToggle, row, label }: { label?: string; p: Person; i: number; tasks: Task[]; open: boolean; onToggle: () => void; row: (a: Task[]) => ReactNode }) {
  const t = useTheme(), c = TONE[i % TONE.length], bg = t.dark ? c[1] : c[0], fg = t.dark ? c[3] : c[2], next = tasks.find(x => x.status === 'open'), n = tasks.filter(x => x.status === 'open').length;
  const about = p.notes.filter(x => !/^emails|^letters/i.test(x)).slice(0, 2).join(' · ');
  return (
    <Flow i={i} style={{ backgroundColor: bg, borderRadius: 28, overflow: 'hidden', marginBottom: 12 }}>
      <Press onPress={() => { Haptics.selectionAsync().catch(() => {}); onToggle(); }} deep={0.985} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: fg, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: bg, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: label ? 17 : 23 }}>{label ? '2' : first(p)[0]}</Text></View>
        <View style={{ flex: 1 }}><Text style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 21 }}>{label || first(p)}</Text><Text numberOfLines={open ? 3 : 2} style={{ color: t.ink, opacity: 0.75, fontSize: 15, lineHeight: 20 }}>{open ? (label ? 'For both. Tick it once and it is done for both.' : about) || 'I am still learning about school and classes' : next ? next.title.replace(new RegExp('^' + first(p) + ': ?', 'i'), '').replace(/^[\p{L}]+(, [\p{L}]+)* and [\p{L}]+: ?/u, '').replace(/^./, x => x.toUpperCase()) : 'Nothing coming up'}</Text></View>
        {n > 0 && !open && <Text style={{ color: fg, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 26 }}>{n}</Text>}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={fg} />
      </Press>
      {open && <Flow style={{ marginHorizontal: 8, marginBottom: 8, borderRadius: 22, overflow: 'hidden', backgroundColor: t.surface }}>{tasks.length ? row(tasks) : <Note t={t} text={`Nothing coming up for ${label ? 'both' : first(p)}. New school emails show here by themselves.`} />}</Flow>}
    </Flow>
  );
}
export function Life({ page }: { page?: boolean } = {}) {
  const { data } = useAssist(); const t = useTheme(), events = useNamed(data?.events), quick = useActs(); const [who, setWho] = useState<string | null>(null), [pull, setPull] = useState(false);
  const all = (data?.tasks || []).filter(x => x.need !== 'know'), tasks = all.filter(x => x.status === 'open'), dated = (data?.tasks || []).filter(x => x.status === 'open'), start = dayStart();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i + 1)).map(d => ({ d, s: slots(d, events, dated, t.dark) })).filter(x => x.s.length);
  const kids = (data?.people || []).filter(p => p.role === 'child'), live = (x: Task) => x.status === 'open' || x.status === 'done', sort = (a: Task[]) => a.sort((p, q) => Number(p.status !== 'open') - Number(q.status !== 'open') || (p.due || 9e15) - (q.due || 9e15));
  const names = (x: Task, p: Person) => new RegExp(`(^|[^\\p{L}])${first(p)}([^\\p{L}]|$)`, 'iu').test(`${x.who || ''} ${x.title}`), both = (x: Task) => kids.filter(p => names(x, p)).length > 1, shared = sort(all.filter(x => live(x) && both(x))), of = (p: Person) => sort(all.filter(x => live(x) && names(x, p) && !both(x))), loose = sort(all.filter(x => live(x) && x.area === 'kids' && !kids.some(p => names(x, p))));
  const row = (a: Task[]) => a.map((x, i) => <Flow key={x.id} i={i}><TaskRow x={x} last={i === a.length - 1} onOpen={() => openTask(x.id)} /></Flow>);
  const kidsPart = <>
        {!page && <Head title="Life" />}
        {(kids.length > 0 || loose.length > 0) && <Title>Children</Title>}
        {kids.map((p, i) => <Child key={p.name} p={p} i={i} tasks={of(p)} open={who === p.name} onToggle={() => setWho(who === p.name ? null : p.name)} row={row} />)}
        {shared.length > 0 && <Child label={kids.map(first).join(' and ')} p={{ name: 'Both', role: 'child', notes: [] }} i={kids.length} tasks={shared} open={who === '*'} onToggle={() => setWho(who === '*' ? null : '*')} row={row} />}
        {loose.length > 0 && <Flow><Card>{row(loose)}</Card></Flow>}
  </>, week = <>
        <Title>The week ahead</Title>
        {days.length ? days.map(({ d, s }, k) => (
          <Flow key={d} i={k} style={{ marginBottom: 12 }}>
            <Text style={{ color: t.soft, fontSize: 15, fontWeight: '600', marginBottom: 6, marginLeft: 2 }}>{dayName(d)}</Text>
            <Card>{s.map((x, i) => <SlotRow key={x.key} s={x} acts={x.ev ? quick.event(x.ev) : x.task ? quick.task(x.task) : []} last={i === s.length - 1} onOpen={x.task ? () => openTask(x.task!.id) : x.ev ? () => openEvent(x.ev!.id) : undefined} />)}</Card>
          </Flow>
        )) : <Card><Note t={t} text="Nothing planned for the next seven days." /></Card>}
  </>, parts = <>
        {PARTS.map(([name, areas, none]) => { const a = all.filter(x => areas.includes(x.area) && (x.status === 'open' || x.status === 'done')).sort((p, q) => Number(p.status !== 'open') - Number(q.status !== 'open') || (p.due || 9e15) - (q.due || 9e15)); return <View key={name}><Title>{name}</Title><Card>{a.length ? row(a) : <Note t={t} text={none} />}</Card></View>; })}
  </>, foot = <>
        <Btn style={{ marginTop: 22 }} icon="add" label="Add something" onPress={() => openAsk()} />
        <Btn style={{ marginTop: 10 }} icon="time-outline" label="History" onPress={() => openHistory()} />
  </>;
  const wide = useWide();
  return <Two pull={pull} onPull={async () => { setPull(true); await refresh(); setPull(false); }} a={wide ? <>{kidsPart}{parts}{foot}</> : <>{kidsPart}{week}</>} b={wide ? week : <>{parts}{foot}</>} />;
}
