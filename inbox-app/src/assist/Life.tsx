// The rest of your life in one place: the week ahead, the kids, movies and trips, home and bills.
import { useState } from 'react';
import { View, Text, ScrollView, RefreshControl } from 'react-native';
import { useTheme } from '@/lib/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Area, Ev, refresh, setAsking, Task, useAssist } from './store';
import { addDays, Btn, Card, dayName, dayStart, Head, Note, Title, TopFade } from './bits';
import { slots, SlotRow, TaskRow } from './Today';
import { TaskSheet } from './TaskSheet';
import { EventSheet } from './EventSheet';
import { History } from './History';

const PARTS: [string, Area[], string][] = [['Kids', ['kids'], 'Classes and school notes show here, from your email or when you tell me.'], ['Movies and trips', ['movie', 'travel'], 'Tickets and trips show here.'], ['Home and bills', ['home'], 'Bills and things for the house show here.']];
export function Life() {
  const { data } = useAssist(); const t = useTheme(); const ins = useSafeAreaInsets(); const [open, setOpen] = useState<string | null>(null), [ev, setEv] = useState<Ev | null>(null), [hist, setHist] = useState(false), [pull, setPull] = useState(false);
  const all = data?.tasks || [], tasks = all.filter(x => x.status === 'open'), start = dayStart();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i + 1)).map(d => ({ d, s: slots(d, data?.events || [], tasks, t.dark) })).filter(x => x.s.length);
  const row = (a: Task[]) => a.map((x, i) => <TaskRow key={x.id} x={x} last={i === a.length - 1} onOpen={() => setOpen(x.id)} />);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView refreshControl={<RefreshControl refreshing={pull} tintColor={t.soft} onRefresh={async () => { setPull(true); await refresh(); setPull(false); }} />} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: ins.bottom + 28 }} showsVerticalScrollIndicator={false}>
        <Head title="Life" />
        <Title>The week ahead</Title>
        {days.length ? days.map(({ d, s }) => (
          <View key={d} style={{ marginBottom: 12 }}>
            <Text style={{ color: t.soft, fontSize: 15, fontWeight: '600', marginBottom: 6, marginLeft: 2 }}>{dayName(d)}</Text>
            <Card>{s.map((x, i) => <SlotRow key={x.key} s={x} last={i === s.length - 1} onOpen={x.task ? () => setOpen(x.task!.id) : x.ev ? () => setEv(x.ev!) : undefined} />)}</Card>
          </View>
        )) : <Card><Note t={t} text="Nothing planned for the next seven days." /></Card>}
        {PARTS.map(([name, areas, none]) => { const a = all.filter(x => areas.includes(x.area) && (x.status === 'open' || x.status === 'done')).sort((p, q) => Number(p.status !== 'open') - Number(q.status !== 'open') || (p.due || 9e15) - (q.due || 9e15)); return <View key={name}><Title>{name}</Title><Card>{a.length ? row(a) : <Note t={t} text={none} />}</Card></View>; })}
        <Btn style={{ marginTop: 22 }} icon="add" label="Add something" onPress={() => setAsking(true)} />
        <Btn style={{ marginTop: 10 }} icon="time-outline" label="History" onPress={() => setHist(true)} />
      </ScrollView>
      <TopFade />
      <EventSheet ev={ev} onClose={() => setEv(null)} />
      <History visible={hist} onClose={() => setHist(false)} />
      <TaskSheet id={open} onClose={() => setOpen(null)} />
    </View>
  );
}
