// Home: everything that needs you, your day as a line of time, and one or two ideas.
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Alert, Linking } from 'react-native';
import { Flow, Now, Press, Roll, Tick } from './motion';
import { Swipe } from './Slide';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useStore, useTheme, FONT_TITLE } from '@/lib/theme';
import { waitingRooms } from '@/components/Deck';
import { Avatar } from '@/components/Avatar';
import { roomName, preview, fmtTime } from '@/lib/matrix';
import { openAsk, openChat, openDetail, openEvent, openHistory, openList, openTask } from '@/lib/layout';
import { call, errText, finish, refresh, setHomeTab, setTask, Task, Ev, useAssist } from './store';
import { AREA, areaColor, Btn, Card, clockText, dayStart, addDays, Head, IconName, isLate, Note, Title, Two, whenText, dayName } from './bits';
import { MoneyBlock, OrdersBlock } from './Blocks';
import { buckets, LIST, ListKey, Step } from './lists';
import { appleOn, askCalendar, calendarAllowed, syncCalendar, useNamed } from './calendar';
import { Act, Acts, useActs } from './Quick';
import { namePlace, placeGuess, placesOn, startPlaces, syncPlaces } from './places';

export function TaskRow({ x, last, onOpen }: { x: Task; last?: boolean; onOpen: () => void }) {
  const acts = useActs().task(x);
  const t = useTheme(), done = x.status !== 'open', sub = x.status === 'done' && x.auto ? x.auto : x.waiting && x.status === 'open' ? ['Waiting for an answer', whenText(x)].filter(Boolean).join(' · ') : x.ask ? x.ask : x.status === 'past' ? 'Its time passed' : x.status === 'no' ? 'Not useful' : (x.kind === 'reply' ? 'Reply ready to check' : [x.who && !x.title.includes(x.who) ? x.who : '', whenText(x), x.place].filter(Boolean).join(' · ') || x.actWhy || x.about || AREA[x.area].label);
  // The tick plays to the end before the row leaves, so you see what happened.
  const [going, setGoing] = useState(false), late = useRef<ReturnType<typeof setTimeout> | undefined>(undefined); useEffect(() => () => clearTimeout(late.current), []);
  const bad = (e: unknown) => { setGoing(false); Alert.alert('That did not work', errText(e)); };
  const tick = () => {
    if (going) return; if (done) { Haptics.selectionAsync().catch(() => {}); setTask(x.id, { status: 'open' }).catch(bad); return; }
    setGoing(true); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); late.current = setTimeout(() => finish(x).then(() => setGoing(false)).catch(bad), 520);
  };
  return (
    <Swipe on={!done && !going} onDone={tick}><View style={{ backgroundColor: t.surface, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: t.line }}><View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Press deep={0.85} onPress={tick} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={`Done: ${x.title}`} style={{ width: 54, minHeight: 64, alignItems: 'center', justifyContent: 'center' }}>
        <Tick on={done || going} icon={x.status === 'past' ? 'time' : x.status === 'no' ? 'remove' : 'checkmark'} />
      </Press>
      <Pressable onPress={() => onOpen()} accessibilityRole="button" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingRight: 14 }}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={{ color: done || going ? t.soft : t.ink, fontSize: 17, lineHeight: 22, fontWeight: '600', textDecorationLine: x.status === 'done' || going ? 'line-through' : 'none' }}>{x.title}</Text>
          {(x.status !== 'done' || !!x.auto) && <Text numberOfLines={1} style={{ color: x.status !== 'open' || x.waiting ? t.soft : x.ask ? t.accent : isLate(x) ? t.red : t.soft, fontSize: 14, marginTop: 1 }}>{isLate(x) && !x.ask && !x.waiting ? 'Late · ' : ''}{sub}</Text>}
        </View>
        <Ionicons name={x.kind === 'reply' ? 'create-outline' : AREA[x.area].icon} size={19} color={areaColor(x.area, t.dark)} />
      </Pressable>
    </View>{acts.length > 0 && !going && <Acts acts={acts} style={{ paddingLeft: 54, paddingRight: 14, paddingBottom: 12 }} />}</View></Swipe>
  );
}
/** One step of something later, shown on the day it should be done. */
export function StepRow({ s, last }: { s: Step; last?: boolean }) {
  const t = useTheme(), [on, setOn] = useState(false);
  const tick = () => { if (on) return; setOn(true); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); setTimeout(() => setTask(s.task.id, { step: s.i, on: true, plan: s.task.plan!.map((q, k) => (k === s.i ? { ...q, done: true } : q)) }).catch(() => setOn(false)), 450); };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: t.line }}>
      <Press deep={0.85} onPress={tick} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`Done: ${s.what}`} style={{ width: 54, minHeight: 64, alignItems: 'center', justifyContent: 'center' }}><Tick on={on} /></Press>
      <Pressable onPress={() => openTask(s.task.id)} accessibilityRole="button" style={{ flex: 1, paddingVertical: 11, paddingRight: 14 }}>
        <Text numberOfLines={2} style={{ color: on ? t.soft : t.ink, fontSize: 17, lineHeight: 22, fontWeight: '600', textDecorationLine: on ? 'line-through' : 'none' }}>{s.what}</Text>
        <Text numberOfLines={1} style={{ color: t.soft, fontSize: 14, marginTop: 1 }}>To prepare for: {s.task.title}{s.task.due ? `, ${dayName(s.task.due)}` : ''}</Text>
      </Pressable>
    </View>
  );
}
export type Slot = { key: string; at: number; end?: number; title: string; sub: string; icon: IconName; color: string; task?: Task; ev?: Ev; past: boolean };
/** Events and timed tasks of one day. Work meetings that touch are shown as one busy block. */
export function slots(day: number, events: Ev[], tasks: Task[], dark: boolean): Slot[] {
  const to = addDays(day, 1), now = Date.now(), out: Slot[] = []; let busy: { a: number; b: number; n: number } | null = null;
  const put = () => { if (busy) out.push({ key: 'b' + busy.a, at: busy.a, end: busy.b, title: busy.n > 1 ? `${busy.n} work meetings` : 'Work meeting', sub: `${clockText(busy.a)} to ${clockText(busy.b)}`, icon: 'briefcase-outline', color: areaColor('work', dark), past: busy.b < now }); busy = null; };
  for (const e of events.filter(e => e.end > day && e.start < to).sort((a, b) => a.start - b.start)) {
    if (e.busy) { if (e.allDay) continue; if (busy && e.start <= busy.b + 5 * 6e4) { busy.b = Math.max(busy.b, e.end); busy.n++; } else { put(); busy = { a: e.start, b: e.end, n: 1 }; } continue; }
    out.push({ key: e.id, at: e.allDay ? day : e.start, end: e.end, title: e.title, sub: [e.allDay ? 'All day' : `${clockText(e.start)} to ${clockText(e.end)}`, e.place].filter(Boolean).join(' · '), icon: 'calendar-outline', color: dark ? '#B9B4FF' : '#5147C9', ev: e, past: e.end < now });
  }
  put();
  for (const x of tasks) if (x.status === 'open' && x.due && x.due >= day && x.due < to && !out.some(o => o.ev && o.title === x.title && Math.abs(o.at - x.due!) < 6e4)) out.push({ key: x.id, at: x.allDay ? day : x.due, title: x.title, sub: [x.allDay ? 'Today' : clockText(x.due), x.place].filter(Boolean).join(' · ').replace(/^Today/, 'Any time'), icon: AREA[x.area].icon, color: areaColor(x.area, dark), task: x, past: !x.allDay && x.due < now });
  return out.sort((a, b) => a.at - b.at);
}
export function SlotRow({ s, last, onOpen, acts }: { s: Slot; last?: boolean; onOpen?: () => void; acts?: Act[] }) {
  const t = useTheme();
  return (
    <Pressable disabled={!onOpen} onPress={onOpen} accessibilityRole={onOpen ? 'button' : undefined} style={{ flexDirection: 'row', gap: 14, paddingHorizontal: 16, minHeight: 58, opacity: s.past ? 0.5 : 1 }}>
      <View style={{ alignItems: 'center', width: 22 }}><View style={{ height: 17 }} /><Ionicons name={s.icon} size={20} color={s.color} />{!last && <View style={{ flex: 1, width: 2, borderRadius: 1, backgroundColor: t.line, marginTop: 5 }} />}</View>
      <View style={{ flex: 1, paddingVertical: 11 }}><Text numberOfLines={2} style={{ color: t.ink, fontSize: 16, lineHeight: 21, fontWeight: '600' }}>{s.title}</Text><Text numberOfLines={1} style={{ color: t.soft, fontSize: 14, marginTop: 1 }}>{s.sub}</Text>{!!acts?.length && <Acts acts={acts} style={{ marginTop: 9, marginBottom: 2 }} />}</View>
    </Pressable>
  );
}

export function Today() {
  const { data, phase } = useAssist(); useStore(); const t = useTheme(), events = useNamed(data?.events), quick = useActs(), actsOf = (s: Slot) => (s.past ? [] : s.ev ? quick.event(s.ev) : s.task ? quick.task(s.task) : []);
  const [pull, setPull] = useState(false), [cal, setCal] = useState(true), [loc, setLoc] = useState(true), [guess, setGuess] = useState<Awaited<ReturnType<typeof placeGuess>>>(null), [busy, setBusy] = useState(''), [, tick] = useState(0);
  const look = useCallback(async () => { setCal(await calendarAllowed()); setLoc(!!(await placesOn())); setGuess(await placeGuess()); }, []);
  useEffect(() => { look(); const h = setInterval(() => tick(x => x + 1), 6e4); return () => clearInterval(h); }, []);
  const all = async () => { setPull(true); await refresh(); await Promise.allSettled([syncCalendar(true), syncPlaces()]); await look(); setPull(false); };
  const now = Date.now(), day = dayStart(), end = addDays(day, 1), tasks = data?.tasks || [], openT = tasks.filter(x => x.status === 'open');
  const B = buckets(tasks), done = tasks.filter(x => x.status !== 'open' && x.need !== 'know' && (x.doneAt || 0) > day);
  const people = waitingRooms('all'), line = slots(day, events, [], t.dark);
  // One question: does anything need you now? Every thing has the time it happens and the time you have to turn to it (act);
  // the screen goes by the second. Things move up by themselves: Upcoming, then Later today, then Now.
  type It = { key: string; at: number; when: number; task?: Task; step?: Step; slot?: Slot };
  const SOON = 60 * 6e4, stepOf = new Map(B.steps.map(x => [x.task.id, x])), its: It[] = [];
  for (const x of openT) { if (x.need === 'know' || x.waiting) continue; const st = stepOf.get(x.id), at = st ? st.at : x.act ?? x.due ?? x.created; its.push({ key: x.id, at: isLate(x) || !!x.ask ? 0 : at, when: x.due || at, task: st ? undefined : x, step: st }); }
  for (const sl of line) if (!sl.past) its.push({ key: 's' + sl.key, at: sl.ev?.allDay ? end - 1 : sl.at - 10 * 6e4, when: sl.at, slot: sl });
  for (const x of B.know) if (x.due && x.due >= day && x.due < end) its.push({ key: 'k' + x.id, at: end - 1, when: x.due, slot: { key: x.id, at: x.due, title: x.title, sub: 'Good to know today', icon: 'information-circle-outline', color: t.soft, task: x, past: false } });
  const order = (a: It[]) => a.sort((p, q) => p.when - q.when), nowL = order(its.filter(x => x.at <= now + SOON)), laterL = order(its.filter(x => x.at > now + SOON && x.at < end)), soonL = its.filter(x => x.at >= end).sort((p, q) => p.at - q.at);
  const n = nowL.length + (people.length ? 1 : 0), nextUp = laterL[0] || soonL[0];
  const h = new Date().getHours(), hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const until = (ms: number) => { const m = Math.max(1, Math.round(ms / 6e4)); return m < 60 ? `in ${m} min` : m < 24 * 60 ? `in ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : dayName(now + ms).toLowerCase(); };
  const rows = (a: It[], more?: ReactNode) => <Card>{a.map((x, i) => { const last = i === a.length - 1 && !more; return <Flow key={x.key} i={i}>{x.step ? <StepRow s={x.step} last={last} /> : x.task ? <TaskRow x={x.task} last={last} onOpen={() => openTask(x.task!.id)} /> : <SlotRow s={x.slot!} acts={actsOf(x.slot!)} last onOpen={x.slot!.task ? () => openTask(x.slot!.task!.id) : x.slot!.ev ? () => openEvent(x.slot!.ev!.id) : undefined} />}{!x.step && !x.task && !last && <View style={{ height: 0.5, backgroundColor: t.line }} />}</Flow>; })}{more}</Card>;
  const moreB: [string, IconName, () => void][] = [['Week and family', 'people-outline', () => openList('life')], ['Money', 'card-outline', () => router.push('/money')], ['Orders', 'cube-outline', () => openList('orders')], [`Waiting${B.waiting.length ? ' · ' + B.waiting.length : ''}`, 'hourglass-outline', () => openList('waiting')], [`Good to know${B.know.length ? ' · ' + B.know.length : ''}`, 'information-circle-outline', () => openList('know')], [`Done${done.length ? ' · ' + done.length : ''}`, 'checkmark-done-outline', () => openHistory()]];
  const answer = async (id: string, yes: boolean) => { setBusy(id + yes); try { await call('/suggest', { id, yes }); } catch (e) { Alert.alert('That did not work', errText(e)); } setBusy(''); };
  const setup: { icon: IconName; title: string; sub: string; go: () => any }[] = [];
  if (data && !cal && appleOn() && data.settings.sees.calendar) setup.push({ icon: 'calendar-outline', title: 'Show it your calendar', sub: 'Work meetings are shared only as “busy”', go: async () => { if (!(await askCalendar())) Alert.alert('Calendar is off', 'You can allow it in iPhone Settings, Apps, Inbox.', [{ text: 'Not now' }, { text: 'Open Settings', onPress: () => Linking.openSettings() }]); look(); } });
  if (data && data.people && !data.people.length) setup.push({ icon: 'people-outline', title: 'Who is in your family?', sub: 'Then it knows which child an email is about', go: () => openDetail('/assistant') });
  if (data && !data.settings.gmail && data.settings.sees.gmail) setup.push({ icon: 'mail-outline', title: 'Connect Gmail', sub: 'For classes, school notes, tickets and bills', go: () => openDetail('/assistant') });
  if (data && !loc && data.settings.sees.places) setup.push({ icon: 'location-outline', title: 'Let it learn your places', sub: 'Choose “Always”. Positions stay on this phone', go: async () => { const r = await startPlaces(); if (r !== 'on') Alert.alert(r === 'while' ? 'One more step' : 'Location is off', 'In iPhone Settings, Apps, Inbox, Location, choose “Always”. Then it can notice when you leave.', [{ text: 'Not now' }, { text: 'Open Settings', onPress: () => Linking.openSettings() }]); look(); } });
  // One list. Unfolded: now and today on the left, what comes later on the right.
  const needs = <>
        <Head title={hello} sub={new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })} />
        {!!(data || phase === 'ok') && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 10, marginLeft: 2 }}>
          <Roll n={n} size={92} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 21, lineHeight: 26 }}>{n === 1 ? 'thing needs you now' : n ? 'things need you now' : 'Nothing needs you now'}</Text>
            <Text numberOfLines={2} style={{ color: t.soft, fontSize: 15, lineHeight: 21, marginTop: 2 }}>{nextUp ? `Next: ${nextUp.step?.what || nextUp.task?.title || nextUp.slot!.title}, ${until(nextUp.at - now)}` : 'Nothing else is coming up'}</Text>
          </View>
        </View>}
        {phase === 'wait' && <Card style={{ marginTop: 10 }}><Note t={t} text="The assistant on your server is getting ready. This can take about 15 minutes after an update. Your chats work as always. Pull down to try again." /></Card>}
        {!!data && !data.settings.claude.ok && <Card style={{ marginTop: 10 }}><Note t={t} text={`Claude is not answering: ${data.settings.claude.error}. Open Settings at the top right to fix it.`} /></Card>}

        {!!data && <Title right={<Pressable onPress={() => openAsk()} accessibilityRole="button" accessibilityLabel="Add something" hitSlop={12} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Ionicons name="add" size={20} color={t.accent} /><Text style={{ color: t.accent, fontSize: 15, fontWeight: '600' }}>Add</Text></Pressable>}>Now</Title>}
        {!!data && (n ? rows(nowL, people.length ? <Pressable onPress={() => setHomeTab('chats')} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 56, borderTopWidth: nowL.length ? 0.5 : 0, borderTopColor: t.line }}>
          <Ionicons name="chatbubbles-outline" size={21} color={t.accent} /><Text style={{ flex: 1, color: t.ink, fontSize: 16, fontWeight: '600' }}>{people.length === 1 ? '1 chat is waiting for your reply' : `${people.length} chats are waiting for your reply`}</Text><Ionicons name="chevron-forward" size={18} color={t.soft} />
        </Pressable> : undefined) : <Card><Note t={t} text="You are free right now. I will alert you when it is time for the next thing." /></Card>)}

        {laterL.length > 0 && <><Title>Later today</Title>{rows(laterL)}</>}
  </>, day2 = <>
        {soonL.length > 0 && <><Title right={soonL.length > 8 ? <Pressable onPress={() => openList('all')} accessibilityRole="button" hitSlop={12}><Text style={{ color: t.accent, fontSize: 15, fontWeight: '600' }}>All {soonL.length}</Text></Pressable> : undefined}>Upcoming</Title>
          {rows(soonL.slice(0, 8))}<Text style={{ color: t.soft, fontSize: 13, marginTop: 6, marginLeft: 4 }}>Nothing to do yet. Each one moves up by itself, with an alert, when it is time.</Text></>}
        {!!data && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 28 }}>{moreB.map(([label, icon, go]) => (
          <Press key={label} deep={0.95} onPress={() => { Haptics.selectionAsync().catch(() => {}); go(); }} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: t.surface }}><Ionicons name={icon} size={18} color={t.soft} /><Text style={{ color: t.ink, fontSize: 15, fontWeight: '600' }}>{label}</Text></Press>))}</View>}
  </>, ideas = <>
        {(guess || !!data?.suggestions.length) && <Title>An idea</Title>}
        {guess && <Card style={{ padding: 16, gap: 12, marginBottom: 10 }}>
          <View style={{ gap: 3 }}><Text style={{ color: t.ink, fontSize: 18, lineHeight: 24, fontFamily: FONT_TITLE, fontWeight: '700' }}>Is this your {guess.as}?</Text><Text style={{ color: t.soft, fontSize: 15, lineHeight: 21 }}>{guess.place.near || 'A place you stop at often'}. You were there {guess.place.n} times.</Text></View>
          <View style={{ flexDirection: 'row', gap: 10 }}><Btn style={{ flex: 1 }} label="No" onPress={async () => { await namePlace(guess.place.id, null); look(); }} /><Btn style={{ flex: 1 }} main label="Yes" onPress={async () => { await namePlace(guess.place.id, guess.as).catch(() => {}); look(); refresh(); }} /></View>
        </Card>}
        {data?.suggestions.slice(0, guess ? 0 : 1).map(s => (
          <Card key={s.id} style={{ padding: 16, gap: 12, marginBottom: 10 }}>
            <View style={{ gap: 4 }}><Text style={{ color: t.ink, fontSize: 18, lineHeight: 24, fontFamily: FONT_TITLE, fontWeight: '700' }}>{s.text}</Text><Text style={{ color: t.soft, fontSize: 15, lineHeight: 21 }}>Why: {s.why}</Text></View>
            <View style={{ flexDirection: 'row', gap: 10 }}><Btn style={{ flex: 1 }} label="Not useful" busy={busy === s.id + false} onPress={() => answer(s.id, false)} />{!!s.link && <Btn style={{ flex: 1 }} label="Read" onPress={() => Linking.openURL(s.link)} />}<Btn style={{ flex: 1 }} main label="Add it" busy={busy === s.id + true} onPress={() => answer(s.id, true)} /></View>
          </Card>
        ))}


  </>, rest = <>
        {!!setup.length && <><Title>Finish setting up</Title><Card>{setup.map((s, i) => (
          <Pressable key={s.title} onPress={s.go} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderBottomWidth: i === setup.length - 1 ? 0 : 0.5, borderBottomColor: t.line }}>
            <Ionicons name={s.icon} size={22} color={t.accent} /><View style={{ flex: 1 }}><Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>{s.title}</Text><Text style={{ color: t.soft, fontSize: 14, marginTop: 1 }}>{s.sub}</Text></View><Ionicons name="chevron-forward" size={18} color={t.soft} />
          </Pressable>))}</Card></>}
  </>;
  return <Two pull={pull} onPull={all} a={needs} b={<>{day2}{ideas}{rest}</>} />;
}
