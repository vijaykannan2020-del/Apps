// One thing, opened: what it is and why, buttons that fit exactly this, and a box to ask or tell it anything about it.
import { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Alert, Linking, Pressable } from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { S, sendText } from '@/lib/matrix';
import { openChat } from '@/lib/layout';
import { call, errText, finish, Option, setTask, Task, useAssist } from './store';
import { Dots, Flow, Press, Tick, Words } from './motion';
import { Slide } from './Slide';
import { FloatMenu } from './FloatMenu';
import { AREA, Btn, Chip, clockText, dayName, IconName, Body, whenText } from './bits';

const ICON: Record<Option['do'], IconName> = { done: 'checkmark', remind: 'alarm-outline', ask: 'help-circle-outline', link: 'open-outline' };
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
let old: Task | undefined;
/** A finished thing that is no longer in the day's list: History hands it over just before opening it. */
export const keepOld = (x: Task) => { old = x; };
export function TaskSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data } = useAssist(); const t = useTheme(); const task: Task | undefined = data?.tasks.find(x => x.id === id) || (old?.id === id ? old : undefined);
  const [draft, setDraft] = useState(''), [title, setTitle] = useState(''), [text, setText] = useState(''), [busy, setBusy] = useState(''), [edit, setEdit] = useState(false);
  useEffect(() => { setDraft(task?.draft || ''); }, [task?.draft, id]);
  useEffect(() => { setTitle(task?.title || ''); }, [task?.title, id]);
  useEffect(() => { setText(''); setEdit(false); }, [id]);
  const close = onClose, talks = useRef(task?.talk?.length || 0); useEffect(() => { talks.current = task?.talk?.length || 0; }, [id]);
  const run = async (k: string, f: () => Promise<any>, end = false) => { if (busy) return; setBusy(k); try { await f(); if (end) close(); } catch (e) { Alert.alert('That did not work', errText(e)); } setBusy(''); };
  if (!task) return <Body onClose={onClose} label=""><Text style={{ color: t.soft, fontSize: 16 }}>{data ? 'This is no longer here.' : 'One moment…'}</Text></Body>;
  const say = (x: string) => { const q = x.trim(); if (q) run('talk', async () => { await call('/task/talk', { id: task.id, text: q }); setText(''); Haptics.selectionAsync().catch(() => {}); }); };
  const answer = (x: string) => run('ask', async () => { await call('/task/answer', { id: task.id, text: x }); Haptics.selectionAsync().catch(() => {}); });
  const at = (k: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + k); d.setHours(h, 0, 0, 0); return +d; };
  const remind = (ms: number) => run('r' + ms, () => setTask(task.id, { remindAt: ms }));
  const choices: [string, number][] = [['In 1 hour', Date.now() + 36e5], ...(new Date().getHours() < 17 ? [['This evening', at(0, 18)] as [string, number]] : []), ['Tomorrow 7 AM', at(1, 7)], ['Tomorrow 6 PM', at(1, 18)]];
  const open = task.status === 'open', opts = (task.options || []).filter(o => o.do !== 'remind' || (o.at || 0) > Date.now());
  const act = (o: Option) => { if (o.do === 'remind') remind(o.at!); else if (o.do === 'ask') say(o.text!); else Linking.openURL(o.link!).catch(() => Alert.alert('That link does not open')); };
  const input = { color: t.ink, fontSize: 16, lineHeight: 23, backgroundColor: t.surface, borderRadius: 18, padding: 14 };
  const know = task.need === 'know', room = task.source.type === 'chat' && task.source.room ? S.rooms.get(task.source.room) : undefined;
  const ymd = (k: number) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, wd = new Date().getDay();
  const moves: [string, string][] = [['Today', ymd(0)], ['Tomorrow', ymd(1)], ['Saturday', ymd(((6 - wd + 7) % 7) || 7)], ['Next Monday', ymd(((1 - wd + 7) % 7) || 7)]];
  const meta = [whenText(task), task.place].filter(Boolean).join(' · ');
  return (
    <Body keepEnd onClose={onClose} label={[task.who, AREA[task.area].label].filter(Boolean).join(' · ')}>
      <View style={{ gap: 6 }}>
        {edit ? <TextInput autoFocus value={title} onChangeText={setTitle} multiline accessibilityLabel="Name" onBlur={() => { setEdit(false); if (title.trim() && title.trim() !== task.title) setTask(task.id, { title: title.trim() }).catch(() => {}); }} style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 26, lineHeight: 32, padding: 0 }} />
          : <Text accessibilityRole="header" onLongPress={() => setEdit(true)} style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 26, lineHeight: 32 }}>{task.title}</Text>}
        {!!meta && <Text style={{ color: t.accent, fontSize: 16, fontWeight: '600' }}>{meta}</Text>}
        {!!(task.about || task.notes) && <Text selectable style={{ color: t.ink, fontSize: 16, lineHeight: 24, marginTop: 4 }}>{task.about || task.notes}</Text>}
        {!!task.remindAt && <Pressable onPress={() => run('x', () => setTask(task.id, { remindAt: null }))} accessibilityRole="button" accessibilityLabel="Remove the reminder" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }}><Ionicons name="alarm" size={18} color={t.accent} /><Text style={{ color: t.ink, fontSize: 15 }}>I will remind you {dayName(task.remindAt).toLowerCase()} at {clockText(task.remindAt)}</Text><Ionicons name="close-circle" size={18} color={t.soft} /></Pressable>}
      </View>

      {!open && <View style={{ ...input, gap: 12 }}><Text style={{ color: t.ink, fontSize: 16, lineHeight: 23 }}>{task.status === 'done' ? (task.auto ? `Closed by itself: ${task.auto.toLowerCase()}` : 'You finished this') : task.status === 'no' ? 'You said this was not useful' : 'Its time passed, so it left Today by itself'}{task.doneAt ? `, ${dayName(task.doneAt).toLowerCase()} at ${clockText(task.doneAt)}` : ''}.</Text><Btn label="Put it back" icon="arrow-undo-outline" main onPress={() => run('back', () => setTask(task.id, { status: 'open' }), true)} /></View>}

      {!!task.plan?.length && <View style={{ gap: 2 }}>{task.plan.map((p, i) => <Flow key={i} i={i}><Pressable onPress={() => { Haptics.selectionAsync().catch(() => {}); setTask(task.id, { step: i, on: !p.done, plan: task.plan!.map((q, k) => (k === i ? { ...q, done: !q.done } : q)) }).catch(() => {}); }} accessibilityRole="checkbox" accessibilityState={{ checked: p.done }} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52 }}>
        <Tick on={p.done} /><View style={{ flex: 1 }}><Text style={{ color: p.done ? t.soft : t.ink, fontSize: 16, lineHeight: 22 }}>{p.what}</Text></View>{!!p.at && <Text style={{ color: t.soft, fontSize: 14, fontWeight: '600' }}>{dayName(p.at) === dayName(task.due || Date.now()) ? clockText(p.at) : `${dayName(p.at)}, ${clockText(p.at)}`}</Text>}
      </Pressable></Flow>)}</View>}

      {open && !!task.ask && <View style={{ backgroundColor: t.surface, borderRadius: 22, padding: 16, gap: 12 }}>
        <Text style={{ color: t.ink, fontSize: 18, lineHeight: 24, fontFamily: FONT_TITLE, fontWeight: '700' }}>{task.ask}</Text>
        {task.choices.length > 0 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{task.choices.map(c => <Chip key={c} label={c} onPress={() => answer(c)} />)}</View>
          : <TextInput placeholder="Type the answer" placeholderTextColor={t.soft} returnKeyType="done" onSubmitEditing={e => { const v = e.nativeEvent.text.trim(); if (v) answer(v); }} style={{ ...input, backgroundColor: t.fill }} />}
        {busy === 'ask' && <Dots label="One moment" />}
      </View>}

      {open && task.kind === 'reply' && <>
        {!!task.question && <Text style={{ color: t.soft, fontSize: 15, lineHeight: 21 }} numberOfLines={5}>“{task.question}”</Text>}
        <TextInput value={draft} onChangeText={setDraft} multiline accessibilityLabel="Reply" style={[input, { minHeight: 170, textAlignVertical: 'top' }]} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{['Shorter', 'Warmer', 'More formal', 'More detail'].map(h => <Chip key={h} label={busy === h ? 'Writing…' : h} onPress={() => run(h, () => call('/task/redraft', { id: task.id, how: h }))} />)}</View>
        <Btn main icon="copy-outline" label="Copy and finish" busy={busy === 'copy'} onPress={() => run('copy', async () => { await Clipboard.setStringAsync(draft); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); await setTask(task.id, { draft }); await finish(task); }, true)} />
        <Text style={{ color: t.soft, fontSize: 13, textAlign: 'center' }}>Check it first. You paste and send it yourself.</Text>
      </>}

      {open && know && <View style={{ gap: 10 }}>
        <Text style={{ color: t.soft, fontSize: 15, lineHeight: 21 }}>Only good to know. There is nothing to do, and it goes away by itself.</Text>
        <Btn main icon="checkmark" label="Got it" onPress={() => { close(); setTimeout(() => finish(task).catch(() => {}), 280); }} />
        <Btn icon="add-circle-outline" label="Make it a task" busy={busy === 'need'} onPress={() => run('need', () => call('/task/set', { id: task.id, need: 'do' }))} />
        <Btn icon="thumbs-down-outline" label="Not useful" onPress={() => { close(); setTimeout(() => finish(task, 'no').catch(() => {}), 280); }} />
      </View>}
      {open && !know && !!task.waiting && <View style={{ ...input, gap: 12 }}><Text style={{ color: t.ink, fontSize: 16, lineHeight: 23 }}>You are waiting for an answer. It stays in Waiting and does not count as late.</Text><Btn main icon="arrow-undo-outline" label="Got the answer" busy={busy === 'w'} onPress={() => run('w', () => setTask(task.id, { waiting: false }))} /></View>}
      {open && !know && task.kind !== 'reply' && !!task.draft && room && <>
        <Text style={{ color: t.soft, fontSize: 15 }}>A reply, ready for you. Change it if you like.</Text>
        <TextInput value={draft} onChangeText={setDraft} multiline accessibilityLabel="Reply" style={[input, { minHeight: 90, textAlignVertical: 'top' }]} />
        <Btn main icon="send" label={`Send to ${task.from?.name || 'the chat'}`} busy={busy === 'send'} onPress={() => { if (!draft.trim()) return; run('send', async () => { await sendText(room, draft.trim()); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); await setTask(task.id, { draft: '' }); }); }} />
        <Text style={{ color: t.soft, fontSize: 13, textAlign: 'center' }}>It is sent only when you tap Send.</Text>
      </>}
      {open && !know && task.kind !== 'reply' && <View style={{ gap: 10 }}>
        {opts.filter(o => o.do !== 'done').map((o, i) => <Flow key={o.label} i={i}><Btn icon={ICON[o.do]} label={o.label} busy={busy === 'r' + o.at || (o.do === 'ask' && busy === 'talk')} onPress={() => act(o)} />{o.do === 'link' && <Text style={{ color: t.soft, fontSize: 13, marginTop: 4, textAlign: 'center' }}>Opens {host(o.link!)}</Text>}</Flow>)}
        {!!task.link && !opts.some(o => o.link === task.link) && <Btn icon="open-outline" label={`Open ${host(task.link)}`} onPress={() => Linking.openURL(task.link)} />}
        {task.source.type === 'chat' && !!task.source.room && S.rooms.has(task.source.room) && <Btn icon="chatbubble-outline" label={`Open the chat with ${task.from?.name || 'them'}`} onPress={() => { const id = task.source.room!; onClose(); setTimeout(() => openChat(id), 350); }} />}
        {!!task.place && <Btn icon="navigate-outline" label="Directions" onPress={() => Linking.openURL('https://maps.apple.com/?daddr=' + encodeURIComponent(task.place))} />}
        <Slide key={task.id} label={opts.find(o => o.do === 'done')?.label ? `Slide: ${opts.find(o => o.do === 'done')!.label}` : 'Slide when it is done'} onDone={() => { close(); setTimeout(() => finish(task).catch(e => Alert.alert('That did not work', errText(e))), 280); }} />
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 20, flexWrap: 'wrap' }}>
          <FloatMenu label="Remind me" items={choices.map(([title, ms]) => ({ title, icon: 'alarm', run: () => remind(ms) }))}><View style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: t.soft, fontSize: 15, fontWeight: '600' }}>{opts.some(o => o.do === 'remind') ? 'Another time' : 'Remind me'}</Text></View></FloatMenu>
          <FloatMenu label="Move to another day" items={moves.map(([title, d]) => ({ title, icon: 'calendar', run: () => run('mv', () => call('/task/set', { id: task.id, due: d })) }))}><View style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: t.soft, fontSize: 15, fontWeight: '600' }}>Move</Text></View></FloatMenu>
          {!task.waiting && <Pressable onPress={() => run('w', () => setTask(task.id, { waiting: true }))} accessibilityRole="button" accessibilityLabel="Waiting for an answer" style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: t.soft, fontSize: 15, fontWeight: '600' }}>Waiting</Text></Pressable>}
          <Pressable onPress={() => { close(); setTimeout(() => finish(task, 'no').catch(() => {}), 280); }} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: t.soft, fontSize: 15, fontWeight: '600' }}>Not for me</Text></Pressable>
        </View>
      </View>}

      {(task.talk || []).map((l, i) => <Flow key={i} style={l.me ? { alignSelf: 'flex-end', maxWidth: '86%', backgroundColor: t.bubbleOut, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10 } : undefined}>{l.me ? <Text selectable style={{ color: t.bubbleOutText, fontSize: 16, lineHeight: 22 }}>{l.text}</Text> : <Words live={i >= talks.current} text={l.text} style={{ color: t.ink, fontSize: 16, lineHeight: 24 }} />}</Flow>)}
      {busy === 'talk' && <Dots label="Reading and thinking" />}
      {open && <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <TextInput value={text} onChangeText={setText} multiline placeholder="Ask or tell me about this" placeholderTextColor={t.soft} style={[input, { flex: 1, minHeight: 50, maxHeight: 140 }]} />
        <Press deep={0.88} onPress={() => say(text)} disabled={!text.trim() || !!busy} accessibilityRole="button" accessibilityLabel="Send" style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: text.trim() ? t.ink : t.fill, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-up" size={22} color={text.trim() ? t.bg : t.soft} /></Press>
      </View>}
      {task.source.type === 'desk' ? <Pressable onPress={() => task.source.rec && router.push({ pathname: '/recording/[id]', params: { id: task.source.rec } })} accessibilityRole="link"><Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>From your recording “{task.from?.subject || 'Desk recording'}” <Text style={{ color: t.ink, fontWeight: '600' }}>Open the summary</Text></Text></Pressable> : <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>{task.from?.chat ? `From your chat with ${task.from.name}, ${dayName(task.from.sent).toLowerCase()}` : task.from ? `From an email by ${task.from.name}, ${dayName(task.from.sent).toLowerCase()}: “${task.from.subject}”` : task.source.label}</Text>}
    </Body>
  );
}
