// Everything you finished, said no to, or that passed by itself, by day. Anything can be put back.
import { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { useTheme } from '@/lib/theme';
import { call, errText, Task, useAssist } from './store';
import { Card, dayName, dayStart, Note, Page } from './bits';
import { TaskRow } from './Today';
import { TaskSheet } from './TaskSheet';

export function History({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme(), { data } = useAssist(); const [list, setList] = useState<Task[] | null>(null), [err, setErr] = useState(''), [open, setOpen] = useState<Task | null>(null);
  useEffect(() => { if (visible) call<{ items: Task[] }>('/history').then(r => { setList(r.items); setErr(''); }).catch(e => setErr(errText(e))); }, [visible, data?.tasks]);
  const days: [number, Task[]][] = []; for (const x of list || []) { const d = dayStart(x.doneAt || x.created), l = days[days.length - 1]; if (l?.[0] === d) l[1].push(x); else days.push([d, [x]]); }
  return (
    <Page visible={visible} onClose={onClose} label="History">
      {!list && !err && <ActivityIndicator color={t.soft} />}{!!err && <Text style={{ color: t.soft, fontSize: 15 }}>{err}</Text>}
      {list && !list.length && <Card><Note t={t} text="Nothing yet. What you finish, and what passes by itself, is kept here." /></Card>}
      {days.map(([d, a]) => <View key={d}><Text accessibilityRole="header" style={{ color: t.soft, fontSize: 15, fontWeight: '600', marginBottom: 6 }}>{dayName(d)}</Text><Card>{a.map((x, i) => <TaskRow key={x.id} x={x} last={i === a.length - 1} onOpen={() => setOpen(x)} />)}</Card></View>)}
      <TaskSheet id={open?.id || null} was={open || undefined} onClose={() => setOpen(null)} />
    </Page>
  );
}
