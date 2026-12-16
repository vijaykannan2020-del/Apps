// One task, opened: change the time, answer its question, or check and copy a reply.
import { useEffect, useState } from 'react';
import { View, Text, TextInput, Alert, Linking } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { call, errText, setTask, Task, useAssist } from './store';
import { AREA, Btn, Chip, Page, whenText } from './bits';

export function TaskSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data } = useAssist(); const t = useTheme(); const task: Task | undefined = data?.tasks.find(x => x.id === id);
  const [draft, setDraft] = useState(''), [title, setTitle] = useState(''), [answer, setAnswer] = useState(''), [busy, setBusy] = useState('');
  useEffect(() => { setDraft(task?.draft || ''); }, [task?.draft, id]);
  useEffect(() => { setTitle(task?.title || ''); setAnswer(''); }, [task?.title, id]);
  const run = async (k: string, f: () => Promise<any>, close = false) => { setBusy(k); try { await f(); if (close) onClose(); } catch (e) { Alert.alert('That did not work', errText(e)); } setBusy(''); };
  if (!task) return null;
  const at = (k: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + k); d.setHours(h, 0, 0, 0); return +d; };
  const times: [string, number][] = [['In 1 hour', Date.now() + 36e5], ...(new Date().getHours() < 17 ? [['This evening', at(0, 18)] as [string, number]] : []), ['Tomorrow 9 AM', at(1, 9)], ['Next week', at(7, 9)]];
  const input = { color: t.ink, fontSize: 16, lineHeight: 23, backgroundColor: t.surface, borderRadius: 16, padding: 14 };
  return (
    <Page visible onClose={onClose} label={AREA[task.area].label + (task.due ? ' · ' + whenText(task) : '')}>
        <View style={{ gap: 4 }}>
          {task.kind === 'reply' ? <Text style={{ color: t.ink, fontFamily: FONT_TITLE, fontSize: 24 }}>{task.title}</Text>
            : <TextInput value={title} onChangeText={setTitle} multiline accessibilityLabel="Task name" onBlur={() => { if (title.trim() && title.trim() !== task.title) setTask(task.id, { title: title.trim() }).catch(() => {}); }} style={{ color: t.ink, fontFamily: FONT_TITLE, fontSize: 24, padding: 0 }} />}
          {!!task.place && <Text style={{ color: t.ink, fontSize: 15 }}>{task.place}</Text>}
          {!!task.notes && <Text style={{ color: t.soft, fontSize: 15, lineHeight: 21 }}>{task.notes}</Text>}
        </View>
        {task.kind === 'reply' ? <>
          {!!task.question && <Text style={{ color: t.soft, fontSize: 15, lineHeight: 21 }} numberOfLines={5}>“{task.question}”</Text>}
          <TextInput value={draft} onChangeText={setDraft} multiline accessibilityLabel="Reply" style={[input, { minHeight: 170, textAlignVertical: 'top' }]} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{['Shorter', 'Warmer', 'More formal', 'More detail'].map(h => <Chip key={h} label={busy === h ? 'Writing…' : h} onPress={() => { if (!busy) run(h, () => call('/task/redraft', { id: task.id, how: h })); }} />)}</View>
          <Btn main icon="copy-outline" label="Copy and finish" busy={busy === 'copy'} onPress={() => run('copy', async () => { await Clipboard.setStringAsync(draft); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); await setTask(task.id, { draft, status: 'done' }); }, true)} />
          <Text style={{ color: t.soft, fontSize: 13, textAlign: 'center' }}>Check it first. You paste and send it yourself.</Text>
        </> : <>
          {!!task.ask && <View style={{ gap: 10 }}>
            <Text style={{ color: t.ink, fontSize: 17, fontWeight: '600' }}>{task.ask}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{task.choices.map(c => <Chip key={c} label={c} onPress={() => { if (!busy) run('ask', () => call('/task/answer', { id: task.id, text: c })); }} />)}</View>
            <TextInput value={answer} onChangeText={setAnswer} placeholder="Or type the answer" placeholderTextColor={t.soft} style={input} returnKeyType="done" onSubmitEditing={() => { if (answer.trim()) run('ask', () => call('/task/answer', { id: task.id, text: answer.trim() })); }} />
            {busy === 'ask' && <Text style={{ color: t.soft }}>One moment…</Text>}
          </View>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{times.map(([l, ms]) => <Chip key={l} label={l} onPress={() => run('t', () => setTask(task.id, { later: ms - Date.now(), due: ms, allDay: false }), true)} />)}{!!task.due && <Chip label="No time" onPress={() => run('t', () => setTask(task.id, { due: null }), true)} />}</View>
          {!!task.link && <Btn icon="open-outline" label="Open the link" onPress={() => Linking.openURL(task.link)} />}
          {!!task.place && <Btn icon="navigate-outline" label="Directions" onPress={() => Linking.openURL('https://maps.apple.com/?daddr=' + encodeURIComponent(task.place))} />}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn style={{ flex: 1 }} label="Not useful" onPress={() => run('no', () => setTask(task.id, { status: 'no' }), true)} />
            <Btn style={{ flex: 1 }} main icon="checkmark" label={task.status === 'done' ? 'Open again' : 'Done'} onPress={() => run('ok', () => setTask(task.id, { status: task.status === 'done' ? 'open' : 'done' }), true)} />
          </View>
        </>}
        <Text style={{ color: t.soft, fontSize: 13 }}>{task.source.type === 'gmail' ? 'From your email: ' : ''}{task.source.label}{task.why && task.why !== 'From an email' ? '\n' + task.why : ''}</Text>
    </Page>
  );
}
