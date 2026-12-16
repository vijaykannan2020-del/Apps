// The rest of your life in one place: the week ahead, the kids, movies and trips, home and bills.
import { ReactNode, useState } from 'react';
import { View, Text, Pressable, Alert, Linking } from 'react-native';
import { Flow, Press } from './motion';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { useNamed } from './calendar';
import { openAsk, openEvent, openHistory, openTask, useWide } from '@/lib/layout';
import { Area, call, Person, refresh, Task, useAssist } from './store';
import { addDays, Btn, Card, dayName, dayStart, Head, Note, Title, Two } from './bits';
import { slots, SlotRow, TaskRow } from './Today';

const STATUS: Record<string, string> = { ordered: 'Ordered', shipped: 'On its way', out: 'Out for delivery', delivered: 'Delivered', delayed: 'Delayed', return: 'Return started', refunded: 'Refunded' };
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
  const { data } = useAssist(); const t = useTheme(), events = useNamed(data?.events); const [who, setWho] = useState<string | null>(null), [pull, setPull] = useState(false);
  const all = (data?.tasks || []).filter(x => x.need !== 'know'), tasks = all.filter(x => x.status === 'open'), start = dayStart();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i + 1)).map(d => ({ d, s: slots(d, events, tasks, t.dark) })).filter(x => x.s.length);
  const kids = (data?.people || []).filter(p => p.role === 'child'), live = (x: Task) => x.status === 'open' || x.status === 'done', sort = (a: Task[]) => a.sort((p, q) => Number(p.status !== 'open') - Number(q.status !== 'open') || (p.due || 9e15) - (q.due || 9e15));
  const names = (x: Task, p: Person) => new RegExp(`(^|[^\\p{L}])${p.name}([^\\p{L}]|$)`, 'iu').test(`${x.who || ''} ${x.title}`), of = (p: Person) => sort(all.filter(x => live(x) && names(x, p))), loose = sort(all.filter(x => live(x) && x.area === 'kids' && !kids.some(p => names(x, p))));
  const orders = data?.orders || [], money = data?.money, usd = (n: number) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const row = (a: Task[]) => a.map((x, i) => <Flow key={x.id} i={i}><TaskRow x={x} last={i === a.length - 1} onOpen={() => openTask(x.id)} /></Flow>);
  const kidsPart = <>
        <Head title="Life" />
        {(kids.length > 0 || loose.length > 0) && <Title>Children</Title>}
        {kids.map((p, i) => <Child key={p.name} p={p} i={i} tasks={of(p)} open={who === p.name} onToggle={() => setWho(who === p.name ? null : p.name)} row={row} />)}
        {loose.length > 0 && <Flow><Card>{row(loose)}</Card></Flow>}
  </>, week = <>
        <Title>The week ahead</Title>
        {days.length ? days.map(({ d, s }, k) => (
          <Flow key={d} i={k} style={{ marginBottom: 12 }}>
            <Text style={{ color: t.soft, fontSize: 15, fontWeight: '600', marginBottom: 6, marginLeft: 2 }}>{dayName(d)}</Text>
            <Card>{s.map((x, i) => <SlotRow key={x.key} s={x} last={i === s.length - 1} onOpen={x.task ? () => openTask(x.task!.id) : x.ev ? () => openEvent(x.ev!.id) : undefined} />)}</Card>
          </Flow>
        )) : <Card><Note t={t} text="Nothing planned for the next seven days." /></Card>}
  </>, parts = <>
        {orders.length > 0 && <><Title>Orders</Title><Card>{orders.map((o, i) => (
          <Pressable key={o.id} onPress={() => Alert.alert(o.what, `${o.store} · ${STATUS[o.status] || o.status}`, [...(o.link ? [{ text: 'Open the order page', onPress: () => { Linking.openURL(o.link!).catch(() => {}); } }] : []), { text: 'Remove from the list', style: 'destructive' as const, onPress: () => { call('/order/hide', { id: o.id }).catch(() => {}); } }, { text: 'Cancel', style: 'cancel' as const }])} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: i === orders.length - 1 ? 0 : 0.5, borderBottomColor: t.line }}>
            <Ionicons name={o.status === 'delivered' ? 'checkmark-circle-outline' : o.status === 'delayed' ? 'alert-circle-outline' : 'cube-outline'} size={22} color={o.status === 'delayed' ? t.red : t.soft} />
            <View style={{ flex: 1 }}><Text numberOfLines={2} style={{ color: t.ink, fontSize: 16, lineHeight: 21, fontWeight: '600' }}>{o.what}</Text><Text numberOfLines={1} style={{ color: o.status === 'delayed' ? t.red : t.soft, fontSize: 14, marginTop: 1 }}>{[o.store, STATUS[o.status] || o.status, o.eta && !/delivered|refunded/.test(o.status) ? `arrives ${dayName(o.eta).toLowerCase()}` : ''].filter(Boolean).join(' · ')}</Text></View>
          </Pressable>))}</Card></>}
        {!!money && (money.month > 0 || money.due.length > 0) && <><Title>Money</Title><Card style={{ padding: 16, gap: 12 }}>
          <View><Text style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 30 }}>{usd(money.month)}</Text><Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>This month, from receipts in your email{money.last > 0 ? `. Last month ${usd(money.last)}` : ''}</Text></View>
          {money.by.slice(0, 6).map(b => <View key={b.area} style={{ gap: 4 }}><View style={{ flexDirection: 'row' }}><Text style={{ flex: 1, color: t.ink, fontSize: 15 }}>{b.area[0].toUpperCase() + b.area.slice(1)}</Text><Text style={{ color: t.ink, fontSize: 15, fontWeight: '600' }}>{usd(b.amount)}</Text></View><View style={{ height: 6, borderRadius: 3, backgroundColor: t.fill }}><View style={{ height: 6, borderRadius: 3, backgroundColor: t.accent, width: `${Math.max(3, Math.round(b.amount / Math.max(1, money.by[0].amount) * 100))}%` }} /></View></View>)}
          {money.due.length > 0 && <View style={{ borderTopWidth: 0.5, borderTopColor: t.line, paddingTop: 10, gap: 8 }}><Text style={{ color: t.soft, fontSize: 14, fontWeight: '600' }}>Bills ahead</Text>{money.due.map(b => <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center' }}><View style={{ flex: 1 }}><Text style={{ color: t.ink, fontSize: 15, fontWeight: '600' }}>{b.who}</Text><Text style={{ color: t.soft, fontSize: 13 }}>{dayName(b.due!)}{b.autopay ? ' · paid by itself' : ''}</Text></View><Text style={{ color: t.ink, fontSize: 15, fontWeight: '600' }}>{usd(b.amount)}</Text></View>)}</View>}
        </Card><Text style={{ color: t.soft, fontSize: 13, lineHeight: 18, marginTop: 6, marginLeft: 4 }}>Only what your emails show. Not your bank, so not all your spending.</Text></>}
        {PARTS.map(([name, areas, none]) => { const a = all.filter(x => areas.includes(x.area) && (x.status === 'open' || x.status === 'done')).sort((p, q) => Number(p.status !== 'open') - Number(q.status !== 'open') || (p.due || 9e15) - (q.due || 9e15)); return <View key={name}><Title>{name}</Title><Card>{a.length ? row(a) : <Note t={t} text={none} />}</Card></View>; })}
  </>, foot = <>
        <Btn style={{ marginTop: 22 }} icon="add" label="Add something" onPress={() => openAsk()} />
        <Btn style={{ marginTop: 10 }} icon="time-outline" label="History" onPress={() => openHistory()} />
  </>;
  const wide = useWide();
  return <Two pull={pull} onPull={async () => { setPull(true); await refresh(); setPull(false); }} a={wide ? <>{kidsPart}{parts}{foot}</> : <>{kidsPart}{week}</>} b={wide ? week : <>{parts}{foot}</>} />;
}
