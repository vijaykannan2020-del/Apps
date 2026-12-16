// Home: everything that needs you, your day as a line of time, and one or two ideas.
import { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, RefreshControl, Alert, Linking } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { Flow, Now, Press, Roll, Tick } from './motion';
import { growFrom } from './Grow';
import { Swipe } from './Slide';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useStore, useTheme, FONT_TITLE } from '@/lib/theme';
import { waitingRooms } from '@/components/Deck';
import { Avatar } from '@/components/Avatar';
import { roomName, preview, fmtTime } from '@/lib/matrix';
import { openChat, openDetail, useSides } from '@/lib/layout';
import { call, errText, finish, refresh, setHomeTab, setTask, Task, Ev, useAssist } from './store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AREA, areaColor, Btn, Card, clockText, dayStart, addDays, Head, IconName, isLate, Note, Title, TopFade, whenText } from './bits';
import { TaskSheet } from './TaskSheet';
import { EventSheet } from './EventSheet';
import { History } from './History';
import { askCalendar, calendarAllowed, syncCalendar } from './calendar';
import { namePlace, placeGuess, placesOn, startPlaces, syncPlaces } from './places';

export function TaskRow({ x, last, onOpen }: { x: Task; last?: boolean; onOpen: () => void }) {
  const box = useRef<React.ComponentRef<typeof View>>(null), t = useTheme(), done = x.status !== 'open', sub = x.ask ? x.ask : x.status === 'past' ? 'Its time passed' : x.status === 'no' ? 'Not useful' : (x.kind === 'reply' ? 'Reply ready to check' : [x.who && !x.title.includes(x.who) ? x.who : '', whenText(x), x.place].filter(Boolean).join(' · ') || x.about || AREA[x.area].label);
  // The tick plays to the end before the row leaves, so you see what happened.
  const [going, setGoing] = useState(false), late = useRef<ReturnType<typeof setTimeout> | undefined>(undefined); useEffect(() => () => clearTimeout(late.current), []);
  const bad = (e: unknown) => { setGoing(false); Alert.alert('That did not work', errText(e)); };
  const tick = () => {
    if (going) return; if (done) { Haptics.selectionAsync().catch(() => {}); setTask(x.id, { status: 'open' }).catch(bad); return; }
    setGoing(true); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); late.current = setTimeout(() => finish(x).then(() => setGoing(false)).catch(bad), 520);
  };
  return (
    <Swipe on={!done && !going} onDone={tick}><View ref={box} collapsable={false} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: t.line }}>
      <Press deep={0.85} onPress={tick} accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={`Done: ${x.title}`} style={{ width: 54, minHeight: 64, alignItems: 'center', justifyContent: 'center' }}>
        <Tick on={done || going} icon={x.status === 'past' ? 'time' : x.status === 'no' ? 'remove' : 'checkmark'} />
      </Press>
      <Pressable onPress={() => growFrom(box.current, onOpen)} accessibilityRole="button" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingRight: 14 }}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={{ color: done || going ? t.soft : t.ink, fontSize: 17, lineHeight: 22, fontWeight: '600', textDecorationLine: x.status === 'done' || going ? 'line-through' : 'none' }}>{x.title}</Text>
          {x.status !== 'done' && <Text numberOfLines={1} style={{ color: x.ask ? t.accent : isLate(x) ? t.red : t.soft, fontSize: 14, marginTop: 1 }}>{isLate(x) && !x.ask ? 'Late · ' : ''}{sub}</Text>}
        </View>
        <Ionicons name={x.kind === 'reply' ? 'create-outline' : AREA[x.area].icon} size={19} color={areaColor(x.area, t.dark)} />
      </Pressable>
    </View></Swipe>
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
export function SlotRow({ s, last, onOpen }: { s: Slot; last?: boolean; onOpen?: () => void }) {
  const t = useTheme(), box = useRef<React.ComponentRef<typeof View>>(null);
  return (
    <Pressable ref={box} collapsable={false} disabled={!onOpen} onPress={() => growFrom(box.current, onOpen!)} accessibilityRole={onOpen ? 'button' : undefined} style={{ flexDirection: 'row', gap: 14, paddingHorizontal: 16, minHeight: 58, opacity: s.past ? 0.5 : 1 }}>
      <View style={{ alignItems: 'center', width: 22 }}><View style={{ height: 17 }} /><Ionicons name={s.icon} size={20} color={s.color} />{!last && <View style={{ flex: 1, width: 2, borderRadius: 1, backgroundColor: t.line, marginTop: 5 }} />}</View>
      <View style={{ flex: 1, paddingVertical: 11 }}><Text numberOfLines={2} style={{ color: t.ink, fontSize: 16, lineHeight: 21, fontWeight: '600' }}>{s.title}</Text><Text numberOfLines={1} style={{ color: t.soft, fontSize: 14, marginTop: 1 }}>{s.sub}</Text></View>
    </Pressable>
  );
}

export function Today() {
  const { data, phase } = useAssist(); useStore(); const t = useTheme();
  const ins = useSafeAreaInsets(), side = useSides(); const [open, setOpen] = useState<string | null>(null), [ev, setEv] = useState<Ev | null>(null), [hist, setHist] = useState(false), [pull, setPull] = useState(false), [cal, setCal] = useState(true), [loc, setLoc] = useState(true), [guess, setGuess] = useState<Awaited<ReturnType<typeof placeGuess>>>(null), [busy, setBusy] = useState(''), [, tick] = useState(0);
  const look = useCallback(async () => { setCal(await calendarAllowed()); setLoc(!!(await placesOn())); setGuess(await placeGuess()); }, []);
  useEffect(() => { look(); const h = setInterval(() => tick(x => x + 1), 6e4); return () => clearInterval(h); }, []);
  const all = async () => { setPull(true); await refresh(); await Promise.allSettled([syncCalendar(true), syncPlaces()]); await look(); setPull(false); };
  const now = Date.now(), day = dayStart(), end = addDays(day, 1), tasks = data?.tasks || [], openT = tasks.filter(x => x.status === 'open');
  const need = openT.filter(x => (x.kind !== 'event' || x.ask) && (!x.due || x.due < end)).sort((a, b) => Number(isLate(b)) - Number(isLate(a)) || (a.due || now + 4e7) - (b.due || now + 4e7)), done = tasks.filter(x => x.status !== 'open').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const people = waitingRooms('all'), line = slots(day, data?.events || [], openT, t.dark), n = need.length + people.length;
  const h = new Date().getHours(), hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const nextUp = line.find(x => !x.past && x.at > now && !x.task?.allDay), until = (ms: number) => { const m = Math.round(ms / 6e4); return m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
  const y = useSharedValue(0), onScroll = useAnimatedScrollHandler(e => { y.value = e.contentOffset.y; });
  const nowAt = line.some(x => x.past) ? (line.findIndex(x => x.at > now) + line.length + 1) % (line.length + 1) : -1; // between what is over and what is next
  const answer = async (id: string, yes: boolean) => { setBusy(id + yes); try { await call('/suggest', { id, yes }); } catch (e) { Alert.alert('That did not work', errText(e)); } setBusy(''); };
  const setup: { icon: IconName; title: string; sub: string; go: () => any }[] = [];
  if (data && !cal && data.settings.sees.calendar) setup.push({ icon: 'calendar-outline', title: 'Show it your calendar', sub: 'Work meetings are shared only as “busy”', go: async () => { if (!(await askCalendar())) Alert.alert('Calendar is off', 'You can allow it in iPhone Settings, Apps, Inbox.', [{ text: 'Not now' }, { text: 'Open Settings', onPress: () => Linking.openSettings() }]); look(); } });
  if (data && data.people && !data.people.length) setup.push({ icon: 'people-outline', title: 'Who is in your family?', sub: 'Then it knows which child an email is about', go: () => openDetail('/assistant') });
  if (data && !data.settings.gmail && data.settings.sees.gmail) setup.push({ icon: 'mail-outline', title: 'Connect Gmail', sub: 'For classes, school notes, tickets and bills', go: () => openDetail('/assistant') });
  if (data && !loc && data.settings.sees.places) setup.push({ icon: 'location-outline', title: 'Let it learn your places', sub: 'Choose “Always”. Positions stay on this phone', go: async () => { const r = await startPlaces(); if (r !== 'on') Alert.alert(r === 'while' ? 'One more step' : 'Location is off', 'In iPhone Settings, Apps, Inbox, Location, choose “Always”. Then it can notice when you leave.', [{ text: 'Not now' }, { text: 'Open Settings', onPress: () => Linking.openSettings() }]); look(); } });
  return (
    <View style={{ flex: 1 }}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} refreshControl={<RefreshControl refreshing={pull} onRefresh={all} tintColor={t.soft} />} contentContainerStyle={{ paddingLeft: 16 + side.left, paddingRight: 16 + side.right, paddingBottom: ins.bottom + 28 }} showsVerticalScrollIndicator={false}>
        <Head title={hello} sub={new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })} />
        {!!(data || phase === 'ok') && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 10, marginLeft: 2 }}>
          <Roll n={n} size={92} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 21, lineHeight: 26 }}>{n === 1 ? 'thing needs you' : n ? 'things need you' : 'all clear'}</Text>
            <Text numberOfLines={2} style={{ color: t.soft, fontSize: 15, lineHeight: 21, marginTop: 2 }}>{nextUp ? `${nextUp.title}, ${until(nextUp.at - now)}` : 'The rest of the day is free'}</Text>
          </View>
        </View>}
        {phase === 'wait' && <Card style={{ marginTop: 10 }}><Note t={t} text="The assistant on your server is getting ready. This can take about 15 minutes after an update. Your chats work as always. Pull down to try again." /></Card>}
        {!!data && !data.settings.claude.ok && <Card style={{ marginTop: 10 }}><Note t={t} text={`Claude is not answering: ${data.settings.claude.error}. Open Settings at the top right to fix it.`} /></Card>}

        <Title>Needs you</Title>
        <Card>
          {need.slice(0, 12).map((x, i) => <Flow key={x.id} i={i}><TaskRow x={x} last={!people.length && i === Math.min(need.length, 12) - 1} onOpen={() => setOpen(x.id)} /></Flow>)}
          {people.slice(0, 3).map((r, i) => (
            <Pressable key={r.id} onPress={() => openChat(r.id)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: i === Math.min(people.length, 3) - 1 && people.length <= 3 ? 0 : 0.5, borderBottomColor: t.line }}>
              <Avatar room={r} size={38} />
              <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>{roomName(r)}</Text><Text numberOfLines={1} style={{ color: t.soft, fontSize: 14 }}>{preview(r)}</Text></View>
              <Text style={{ color: t.soft, fontSize: 13 }}>{fmtTime(r.lastTs)}</Text>
            </Pressable>
          ))}
          {people.length > 3 && <Pressable onPress={() => setHomeTab('chats')} accessibilityRole="button" style={{ padding: 14 }}><Text style={{ color: t.accent, fontSize: 15, fontWeight: '600' }}>{people.length - 3} more {people.length === 4 ? 'person' : 'people'} waiting</Text></Pressable>}
          {!n && <Note t={t} text="Nothing is waiting for you." />}
        </Card>

        {!!data && <>
          <Title>Your day</Title>
          <Card>{line.length ? line.map((s, i) => <View key={s.key}>{i === nowAt && <Now label={clockText(now)} />}<SlotRow s={s} last={i === line.length - 1} onOpen={s.task ? () => setOpen(s.task!.id) : s.ev ? () => setEv(s.ev!) : undefined} />{nowAt === line.length && i === line.length - 1 && <Now label={clockText(now)} />}</View>) : <Note t={t} text={cal ? 'Nothing planned today.' : 'Your day shows here when it can see your calendar.'} />}</Card>
        </>}

        {(guess || !!data?.suggestions.length) && <Title>Ideas for you</Title>}
        {guess && <Card style={{ padding: 16, gap: 12, marginBottom: 10 }}>
          <View style={{ gap: 3 }}><Text style={{ color: t.ink, fontSize: 18, lineHeight: 24, fontFamily: FONT_TITLE, fontWeight: '700' }}>Is this your {guess.as}?</Text><Text style={{ color: t.soft, fontSize: 15, lineHeight: 21 }}>{guess.place.near || 'A place you stop at often'}. You were there {guess.place.n} times.</Text></View>
          <View style={{ flexDirection: 'row', gap: 10 }}><Btn style={{ flex: 1 }} label="No" onPress={async () => { await namePlace(guess.place.id, null); look(); }} /><Btn style={{ flex: 1 }} main label="Yes" onPress={async () => { await namePlace(guess.place.id, guess.as).catch(() => {}); look(); refresh(); }} /></View>
        </Card>}
        {data?.suggestions.map(s => (
          <Card key={s.id} style={{ padding: 16, gap: 12, marginBottom: 10 }}>
            <View style={{ gap: 4 }}><Text style={{ color: t.ink, fontSize: 18, lineHeight: 24, fontFamily: FONT_TITLE, fontWeight: '700' }}>{s.text}</Text><Text style={{ color: t.soft, fontSize: 15, lineHeight: 21 }}>Why: {s.why}</Text></View>
            <View style={{ flexDirection: 'row', gap: 10 }}><Btn style={{ flex: 1 }} label="Not useful" busy={busy === s.id + false} onPress={() => answer(s.id, false)} />{!!s.link && <Btn style={{ flex: 1 }} label="Read" onPress={() => Linking.openURL(s.link)} />}<Btn style={{ flex: 1 }} main label="Add it" busy={busy === s.id + true} onPress={() => answer(s.id, true)} /></View>
          </Card>
        ))}

        {!!setup.length && <><Title>Finish setting up</Title><Card>{setup.map((s, i) => (
          <Pressable key={s.title} onPress={s.go} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderBottomWidth: i === setup.length - 1 ? 0 : 0.5, borderBottomColor: t.line }}>
            <Ionicons name={s.icon} size={22} color={t.accent} /><View style={{ flex: 1 }}><Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>{s.title}</Text><Text style={{ color: t.soft, fontSize: 14, marginTop: 1 }}>{s.sub}</Text></View><Ionicons name="chevron-forward" size={18} color={t.soft} />
          </Pressable>))}</Card></>}
        {!!data && <Title right={<Pressable onPress={() => setHist(true)} accessibilityRole="button" hitSlop={12}><Text style={{ color: t.accent, fontSize: 15, fontWeight: '600' }}>History</Text></Pressable>}>Done today</Title>}
        {!!data && !done.length && <Card><Note t={t} text="Things you finish show here until midnight. After that they are in History." /></Card>}
        {!!done.length && <><Card>{done.slice(0, 8).map((x, i) => <Flow key={x.id}><TaskRow x={x} last={i === Math.min(done.length, 8) - 1} onOpen={() => setOpen(x.id)} /></Flow>)}</Card></>}
      </Animated.ScrollView>
      <TopFade y={y} />
      <TaskSheet id={open} onClose={() => setOpen(null)} />
      <EventSheet ev={ev} onClose={() => setEv(null)} />
      <History visible={hist} onClose={() => setHist(false)} />
    </View>
  );
}
