// One thing, opened: what it is and why, buttons that fit exactly this, and a box to ask or tell it anything about it.
import { useEffect, useState } from 'react';
import { View, Text, TextInput, Alert, Linking, Pressable, useWindowDimensions } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { Area, call, errText, finish, Option, setTask, Task, useAssist } from './store';
import { Dots, Flow, Press } from './motion';
import { FloatMenu } from './FloatMenu';
import { Glass } from '@/components/Glass';
import { AREA, Btn, Chip, clockText, dayName, IconName, Page, whenText } from './bits';

const ICON: Record<Option['do'], IconName> = { done: 'checkmark', remind: 'alarm-outline', ask: 'help-circle-outline', link: 'open-outline' };
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** Looks like a button; the menu around it takes the tap. */
function Look({ icon, label }: { icon: IconName; label: string }) { const t = useTheme(), w = (Math.min(useWindowDimensions().width, 640) - 50) / 2; return <Glass style={{ borderRadius: 25, backgroundColor: t.fill, width: w }}><View style={{ width: w, minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}><Ionicons name={icon} size={18} color={t.ink} /><Text style={{ color: t.ink, fontSize: 15, fontWeight: '600' }}>{label}</Text></View></Glass>; }
/** `was`: a finished thing opened from History. */
export function TaskSheet({ id, onClose, was }: { id: string | null; onClose: () => void; was?: Task }) {
  const { data } = useAssist(); const t = useTheme(); const task: Task | undefined = data?.tasks.find(x => x.id === id) || (was?.id === id ? was : undefined);
  const [draft, setDraft] = useState(''), [title, setTitle] = useState(''), [text, setText] = useState(''), [busy, setBusy] = useState(''), [edit, setEdit] = useState(false);
  useEffect(() => { setDraft(task?.draft || ''); }, [task?.draft, id]);
  useEffect(() => { setTitle(task?.title || ''); }, [task?.title, id]);
  useEffect(() => { setText(''); setEdit(false); }, [id]);
  const run = async (k: string, f: () => Promise<any>, close = false) => { if (busy) return; setBusy(k); try { await f(); if (close) onClose(); } catch (e) { Alert.alert('That did not work', errText(e)); } setBusy(''); };
  if (!task) return null;
  const say = (x: string) => { const q = x.trim(); if (q) run('talk', async () => { await call('/task/talk', { id: task.id, text: q }); setText(''); Haptics.selectionAsync().catch(() => {}); }); };
  const answer = (x: string) => run('ask', async () => { await call('/task/answer', { id: task.id, text: x }); Haptics.selectionAsync().catch(() => {}); });
  const at = (k: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + k); d.setHours(h, 0, 0, 0); return +d; };
  const remind = (ms: number) => run('r' + ms, () => setTask(task.id, { remindAt: ms }));
  const choices: [string, number][] = [['In 1 hour', Date.now() + 36e5], ...(new Date().getHours() < 17 ? [['This evening', at(0, 18)] as [string, number]] : []), ['Tomorrow 7 AM', at(1, 7)], ['Tomorrow 6 PM', at(1, 18)]];
  const open = task.status === 'open', opts = (task.options || []).filter(o => o.do !== 'remind' || (o.at || 0) > Date.now());
  const act = (o: Option) => { if (o.do === 'done') { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); run('o' + o.label, () => finish(task), true); } else if (o.do === 'remind') remind(o.at!); else if (o.do === 'ask') say(o.text!); else Linking.openURL(o.link!).catch(() => Alert.alert('That link does not open')); };
  const input = { color: t.ink, fontSize: 16, lineHeight: 23, backgroundColor: t.surface, borderRadius: 18, padding: 14 };
  const meta = [task.who, whenText(task), task.place].filter(Boolean).join(' · ');
  return (
    <Page visible onClose={onClose} label={AREA[task.area].label}>
      <View style={{ gap: 6 }}>
        {edit ? <TextInput autoFocus value={title} onChangeText={setTitle} multiline accessibilityLabel="Name" onBlur={() => { setEdit(false); if (title.trim() && title.trim() !== task.title) setTask(task.id, { title: title.trim() }).catch(() => {}); }} style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 26, lineHeight: 32, padding: 0 }} />
          : <Text accessibilityRole="header" onLongPress={() => setEdit(true)} style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 26, lineHeight: 32 }}>{task.title}</Text>}
        {!!meta && <Text style={{ color: t.accent, fontSize: 16, fontWeight: '600' }}>{meta}</Text>}
        {!!(task.about || task.notes) && <Text selectable style={{ color: t.ink, fontSize: 16, lineHeight: 24, marginTop: 4 }}>{task.about || task.notes}</Text>}
        {!!task.remindAt && <Pressable onPress={() => run('x', () => setTask(task.id, { remindAt: null }))} accessibilityRole="button" accessibilityLabel="Remove the reminder" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }}><Ionicons name="alarm" size={18} color={t.accent} /><Text style={{ color: t.ink, fontSize: 15 }}>I will remind you {dayName(task.remindAt).toLowerCase()} at {clockText(task.remindAt)}</Text><Ionicons name="close-circle" size={18} color={t.soft} /></Pressable>}
      </View>

      {!open && <View style={{ ...input, gap: 12 }}><Text style={{ color: t.ink, fontSize: 16, lineHeight: 23 }}>{task.status === 'done' ? 'You finished this' : task.status === 'no' ? 'You said this was not useful' : 'Its time passed, so it left Today by itself'}{task.doneAt ? `, ${dayName(task.doneAt).toLowerCase()} at ${clockText(task.doneAt)}` : ''}.</Text><Btn label="Put it back" icon="arrow-undo-outline" onPress={() => run('back', () => setTask(task.id, { status: 'open' }), true)} /></View>}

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

      {open && task.kind !== 'reply' && <View style={{ gap: 10 }}>
        {opts.map((o, i) => <Flow glass key={o.label} i={i}><Btn main={i === 0 && !task.ask} icon={ICON[o.do]} label={o.label} busy={busy === 'o' + o.label || busy === 'r' + o.at} onPress={() => act(o)} />{o.do === 'link' && <Text style={{ color: t.soft, fontSize: 13, marginTop: 4, textAlign: 'center' }}>Opens {host(o.link!)}</Text>}</Flow>)}
        {!opts.some(o => o.do === 'done') && <Btn main={!opts.length && !task.ask} icon="checkmark" label="Done" onPress={() => run('done', () => finish(task), true)} />}
        {!!task.link && !opts.some(o => o.link === task.link) && <Btn icon="open-outline" label={`Open ${host(task.link)}`} onPress={() => Linking.openURL(task.link)} />}
        {!!task.place && <Btn icon="navigate-outline" label="Directions" onPress={() => Linking.openURL('https://maps.apple.com/?daddr=' + encodeURIComponent(task.place))} />}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <FloatMenu style={{ flex: 1 }} label="Remind me" items={choices.map(([title, ms]) => ({ title, icon: 'alarm', run: () => remind(ms) }))}><Look icon="alarm-outline" label={opts.some(o => o.do === 'remind') ? 'Another time' : 'Remind me'} /></FloatMenu>
          <FloatMenu style={{ flex: 1 }} label="More" items={[{ title: 'Change the name', icon: 'pencil', run: () => setEdit(true) }, ...(Object.keys(AREA) as Area[]).filter(k => k !== task.area && k !== 'other').map(k => ({ title: `Move to ${AREA[k].label}`, icon: 'folder', run: () => { run('area', () => setTask(task.id, { area: k })); } })), { title: 'Not useful', icon: 'hand.thumbsdown', red: true, run: () => { run('no', () => finish(task, 'no'), true); } }]}><Look icon="ellipsis-horizontal" label="More" /></FloatMenu>
        </View>
      </View>}

      {(task.talk || []).map((l, i) => <Text key={i} selectable style={l.me ? { alignSelf: 'flex-end', maxWidth: '86%', overflow: 'hidden', color: t.bubbleOutText, backgroundColor: t.bubbleOut, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, lineHeight: 22 } : { color: t.ink, fontSize: 16, lineHeight: 24 }}>{l.text}</Text>)}
      {busy === 'talk' && <Dots label="Reading and thinking" />}
      {open && <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <TextInput value={text} onChangeText={setText} multiline placeholder="Ask or tell me about this" placeholderTextColor={t.soft} style={[input, { flex: 1, minHeight: 50, maxHeight: 140 }]} />
        <Press deep={0.88} onPress={() => say(text)} disabled={!text.trim() || !!busy} accessibilityRole="button" accessibilityLabel="Send" style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: text.trim() ? t.accent : t.fill, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-up" size={22} color={text.trim() ? t.accentInk : t.soft} /></Press>
      </View>}
      <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>{task.from ? `From an email by ${task.from.name}, ${dayName(task.from.sent).toLowerCase()}: “${task.from.subject}”` : task.source.label}</Text>
    </Page>
  );
}
