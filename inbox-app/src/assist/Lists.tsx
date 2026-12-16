// One list, opened from a tile: Today, Late, Waiting, everything, or what is only good to know. "All" can be searched and narrowed.
import { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { openTask } from '@/lib/layout';
import { AREA, Card, Chip, Note } from './bits';
import { buckets, ListKey } from './lists';
import { Area, Task, useAssist } from './store';
import { StepRow, TaskRow } from './Today';

const EMPTY: Record<ListKey, string> = { today: 'Nothing left for today.', late: 'Nothing is late.', waiting: 'You are not waiting for anyone. Open a task and tap “Waiting for an answer” when the next move is somebody else’s.', all: 'Nothing is open.', know: 'Nothing new to know.' };
export function Lists({ k }: { k: ListKey }) {
  const { data } = useAssist(), t = useTheme(), ins = useSafeAreaInsets(), [q, setQ] = useState(''), [area, setArea] = useState<Area | 'all'>('all');
  const B = buckets(data?.tasks || []), ok = (x: Task) => (area === 'all' || x.area === area) && (!q.trim() || `${x.title} ${x.who || ''} ${x.about || ''} ${x.place}`.toLowerCase().includes(q.trim().toLowerCase()));
  const rows = (a: Task[]) => <Card>{a.map((x, i) => <TaskRow key={x.id} x={x} last={i === a.length - 1} onOpen={() => openTask(x.id)} />)}</Card>;
  const part = (name: string, a: Task[]) => (a.length ? <View key={name} style={{ gap: 8 }}><Text accessibilityRole="header" style={{ color: t.soft, fontSize: 15, fontWeight: '600', marginLeft: 4 }}>{name} · {a.length}</Text>{rows(a)}</View> : null);
  const used = (Object.keys(AREA) as Area[]).filter(a => B.all.some(x => x.area === a)), nodate = B.all.filter(x => !x.waiting && !x.due && !B.today.includes(x));
  const one = k === 'all' ? [] : (k === 'today' ? B.today : B[k]).filter(ok), steps = k === 'today' ? B.steps : [], none = k === 'all' ? !B.all.filter(ok).length : !one.length && !steps.length;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingLeft: 16 + ins.left, paddingRight: 16 + ins.right, paddingTop: 8, paddingBottom: 40, gap: 16, width: '100%', maxWidth: 680, alignSelf: 'center' }}>
      {k === 'all' && <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: t.fill, borderRadius: 16, paddingHorizontal: 12, height: 46 }}><Ionicons name="search" size={17} color={t.soft} /><TextInput value={q} onChangeText={setQ} placeholder="Search everything open" placeholderTextColor={t.soft} autoCorrect={false} returnKeyType="search" accessibilityLabel="Search" style={{ flex: 1, color: t.ink, fontSize: 17 }} /></View>
        {used.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}><Chip label="All" on={area === 'all'} onPress={() => setArea('all')} />{used.map(a => <Chip key={a} label={AREA[a].label} on={area === a} onPress={() => setArea(a)} />)}</ScrollView>}
        {part('Late', B.late.filter(ok))}{part('Today', B.today.filter(ok))}{part('Coming up', B.soon.filter(ok))}{part('Waiting for an answer', B.waiting.filter(ok))}{part('Any time', nodate.filter(ok))}
      </>}
      {steps.length > 0 && <Card>{steps.map((s, i) => <StepRow key={s.task.id + s.i} s={s} last={i === steps.length - 1} />)}</Card>}
      {one.length > 0 && rows(one)}
      {none && <Card><Note t={t} text={q.trim() || area !== 'all' ? 'Nothing matches.' : EMPTY[k]} /></Card>}
      {k === 'know' && !none && <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>Nothing to do here. Tick one to clear it, or leave it: it goes away by itself after three days.</Text>}
    </ScrollView>
  );
}
