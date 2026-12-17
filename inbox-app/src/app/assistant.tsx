// The assistant's settings in three parts: what it can see, what it knows about you, what it can do by itself.
import { ReactNode, useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, Switch, Alert, Linking, Share, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { openDetail, useSides } from '@/lib/layout';
import { api, isGroup, netOf, NETS, roomName } from '@/lib/matrix';
import { chatsToPick, choose, clearChosen, useChosen } from '@/assist/chats';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { call, errText, Fact, Person, refresh, Topic, useAssist } from '@/assist/store';
import { ago, Btn, Chip, Page, TOPIC, topicsOn, IconName } from '@/assist/bits';
import { appleOn, askCalendar, Cal, calendarAllowed, listCals, setApple, setShare } from '@/assist/calendar';
import { listPlaces, namePlace, placesOn, startPlaces, stopPlaces } from '@/assist/places';
import type { Place } from '@/assist/placesCore';

const SHARE = { full: 'Full details', busy: 'Busy only', off: 'Off' } as const;
const NAMES = { home: 'Home', office: 'Office', school: 'School' } as Record<string, string>;
type Form = 'gmail' | 'chats' | 'ics' | 'feed' | 'topic' | 'key' | 'place' | 'fact' | 'person' | null;
const ROLES: [string, string][] = [['child', 'Child'], ['partner', 'Wife or husband'], ['family', 'Family'], ['friend', 'Friend']];

const Row = ({ icon, label, sub, right, onPress, last, red }: { icon?: IconName; label: string; sub?: string; right?: ReactNode; onPress?: () => void; last?: boolean; red?: boolean }) => { const t = useTheme(); return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={({ pressed }) => [st.row, { backgroundColor: pressed ? t.fill : 'transparent', borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
      {icon && <Ionicons name={icon} size={21} color={t.soft} />}
      <View style={{ flex: 1 }}><Text style={{ color: red ? t.red : t.ink, fontSize: 16, lineHeight: 21, fontWeight: '600' }}>{label}</Text>{!!sub && <Text style={{ color: t.soft, fontSize: 14, lineHeight: 19, marginTop: 1 }}>{sub}</Text>}</View>
      {right ?? (onPress && !red ? <Ionicons name="chevron-forward" size={18} color={t.soft} /> : null)}
    </Pressable>
  ); };
const H = ({ children, note }: { children: string; note?: string }) => { const t = useTheme(); return <View style={{ marginTop: 30, marginBottom: 10 }}><Text accessibilityRole="header" style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 21 }}>{children}</Text>{!!note && <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20, marginTop: 2 }}>{note}</Text>}</View>; };

export default function Assistant() {
  const t = useTheme(), side = useSides(); const { data, phase } = useAssist(); const s = data?.settings; const on = topicsOn(s?.topics);
  const [form, setForm] = useState<Form>(null), [a, setA] = useState(''), [b, setB] = useState(''), [role, setRole] = useState('child'), [busyOnly, setBusyOnly] = useState(true), [topic, setTopic] = useState<Topic>('immigration'), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [pick, setPick] = useState<any>(null);
  const [apple, setAppleOn] = useState(appleOn()); const [deep, setDeep] = useState(false); const [cals, setCals] = useState<Cal[]>([]), [calOk, setCalOk] = useState(false), [loc, setLoc] = useState(false), [places, setPlaces] = useState<Place[]>([]);
  const look = useCallback(async () => { setAppleOn(appleOn()); setCalOk(await calendarAllowed()); setCals(appleOn() ? await listCals().catch(() => []) : []); setLoc(!!(await placesOn())); setPlaces(await listPlaces()); }, []);
  useEffect(() => { look(); refresh(); }, []);
  const open = (f: Form, x = '', y = '', p: any = null) => { setForm(f); setA(x); setB(y); setPick(p); setErr(''); };
  const run = async (k: string, f: () => Promise<any>) => { setBusy(k); setErr(''); try { await f(); setForm(null); } catch (e) { if (form) setErr(errText(e)); else Alert.alert('That did not work', errText(e)); } setBusy(''); };
  const sees = (k: string, v: boolean) => run('see' + k, () => call('/settings', { sees: { [k]: v } }));
  const toSettings = (title: string, text: string) => Alert.alert(title, text, [{ text: 'Not now' }, { text: 'Open Settings', onPress: () => Linking.openSettings() }]);

  const card = { backgroundColor: t.surface, borderRadius: 20, overflow: 'hidden' as const };
  const sw = (label: string, v: boolean, f: (v: boolean) => void) => <Switch accessibilityLabel={label} value={v} onValueChange={f} trackColor={{ true: t.dark ? '#D9694A' : t.accent, false: t.fill }} />;
  const field = (label: string, v: string, set: (v: string) => void, more: object = {}) => <View style={{ gap: 6 }}><Text style={{ color: t.soft, fontSize: 14 }}>{label}</Text><TextInput accessibilityLabel={label} value={v} onChangeText={set} autoCapitalize="none" autoCorrect={false} placeholderTextColor={t.soft} style={{ color: t.ink, backgroundColor: t.surface, fontSize: 17, borderRadius: 16, paddingHorizontal: 14, height: 52 }} {...more} /></View>;
  const bad = err ? <Text style={{ color: t.red, fontSize: 15, lineHeight: 21 }}>{err}</Text> : null;
  const facts = (data?.facts || []).filter(f => f.status !== 'forgotten' && f.text).sort((x, y) => Number(y.level === 'habit') - Number(x.level === 'habit'));

  const mails = s?.gmails || (s?.gmail ? [s.gmail] : []), chosen = useChosen(), count = Object.keys(chosen).length;
  const [find, setFind] = useState(''), [first, setFirst] = useState<string[]>([]), rooms = form === 'chats' ? chatsToPick().filter(r => roomName(r).toLowerCase().includes(find.trim().toLowerCase())).sort((x, y) => Number(first.includes(y.id)) - Number(first.includes(x.id))).slice(0, 60) : [];
  const flip = (id: string, v: boolean) => { choose(id, v).catch(e => Alert.alert('That did not work', errText(e))); };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingTop: 0, paddingBottom: 40, paddingLeft: 16 + side.left, paddingRight: 16 + side.right, width: '100%', maxWidth: 640 + side.right, alignSelf: 'center' }}>
        <View style={[card, { marginTop: 12 }]}><Row icon="chatbubbles-outline" label="Accounts and chat settings" sub="WhatsApp, Instagram, notifications, theme, backup" last onPress={() => openDetail('/accounts')} /></View>

        {!s ? <Text style={{ color: t.soft, fontSize: 16, lineHeight: 23, marginTop: 24 }}>{phase === 'no' ? 'The assistant belongs to the owner of this server. Your chats work as always.' : 'The assistant on your server is not answering yet. Your chats work as always.'}</Text> : <>
          <H note="Off means it stops looking. Calendar and places are then also deleted from your server.">What it can see</H>
          <View style={card}>
            <Row icon="calendar-outline" label="Calendar" sub={!s.sees.calendar ? 'Off' : apple && !calOk ? 'Needs your permission' : 'On'} right={sw('Calendar', s.sees.calendar && (calOk || !apple), async v => { if (v) { if (apple && !(await askCalendar())) { toSettings('Calendar is off', 'Allow it in iPhone Settings, Apps, Inbox, Calendars.'); return; } await sees('calendar', true); if (apple) await askCalendar(); } else await sees('calendar', false); look(); })} />
            {s.sees.calendar && <Row icon="phone-portrait-outline" label="iPhone calendars" sub={apple ? 'On. The calendars of your iPhone, listed below' : 'Off. Only your calendar links are used'} right={sw('iPhone calendars', apple, v => run('x', async () => { if (v && !(await askCalendar())) { toSettings('Calendar is off', 'Allow it in iPhone Settings, Apps, Inbox, Calendars.'); return; } await setApple(v); await refresh(); await look(); }))} />}
            {s.sees.calendar && apple && calOk && cals.map(c => <Row key={c.id} label={c.title} sub={`${c.account ? c.account + ' · ' : ''}${SHARE[c.share]}`} right={<View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.color }} />} onPress={() => Alert.alert(c.title, 'How much may it see?', [...(['full', 'busy', 'off'] as const).map(k => ({ text: SHARE[k], onPress: async () => { try { await setShare(c.id, k); } catch (e) { Alert.alert('That did not work', errText(e)); } look(); } })), { text: 'Cancel', style: 'cancel' as const }])} />)}
            {s.ics.map(c => <Row key={c.id} icon="link-outline" label={c.name} sub={c.error ? c.error : c.busy ? 'Calendar link · Busy only. Tap for names and Join' : 'Calendar link · Full details'} onPress={() => Alert.alert(c.name, c.busy ? 'Busy only: no names. Full details shows the names, places and the Join button; they are then kept on your server.' : 'Full details: names, places and the Join button.', [{ text: c.busy ? 'Full details' : 'Busy only', onPress: () => run('x', () => call('/ics/set', { id: c.id, busy: !c.busy })) }, { text: 'Remove', style: 'destructive', onPress: () => run('x', () => call('/disconnect/ics', { id: c.id })) }, { text: 'Cancel', style: 'cancel' }])} />)}
            <Row icon="add" label="Add a calendar link" sub="Google, Outlook or any ICS address" onPress={() => { setBusyOnly(false); open('ics'); }} />
            <Row icon="mail-outline" label="Gmail" sub={!mails.length ? 'Not connected' : mails.length === 1 ? '1 address' : `${mails.length} addresses`} right={mails.length ? sw('Gmail', s.sees.gmail, v => sees('gmail', v)) : undefined} onPress={mails.length ? undefined : () => open('gmail')} />
            {mails.map(g => <Row key={g.user} label={g.user} sub={g.error || (g.at ? `Read ${ago(g.at)} ago` : 'First read starting')} onPress={() => Alert.alert('Gmail', g.user, [{ text: 'Change password', onPress: () => open('gmail', g.user) }, { text: 'Disconnect', style: 'destructive', onPress: () => Alert.alert('Disconnect this address?', 'Open things that came from it are removed from Inbox too. Your emails are not touched.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Disconnect', style: 'destructive', onPress: () => run('x', () => call('/disconnect/gmail', { user: g.user })) }]) }, { text: 'Cancel', style: 'cancel' }])} />)}
            {mails.length > 0 && mails.length < 3 && <Row icon="add" label="Add another Gmail" onPress={() => open('gmail')} />}
            {mails.length > 0 && <Row icon="card-outline" label="Money and orders, from email" sub={s.sees.money ? 'On. Amounts from receipts and bills, and where your orders are' : 'Off'} right={sw('Money and orders, from email', s.sees.money, v => sees('money', v))} />}
            <Row icon="location-outline" label="Places" sub={loc && s.sees.places ? 'On. Positions stay on this phone; only “left home at 8:10” goes to your server' : 'Off'} right={sw('Places', loc && s.sees.places, async v => { if (v) { const r = await startPlaces(); if (r !== 'on') { toSettings(r === 'while' ? 'One more step' : 'Location is off', 'In iPhone Settings, Apps, Inbox, Location, choose “Always”. Then switch this on again.'); return; } await sees('places', true); look(); } else Alert.alert('Switch off places?', 'It also forgets the places and times it learned.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Switch off', style: 'destructive', onPress: async () => { await stopPlaces(true); await sees('places', false); look(); } }]); })} />
            <Row icon="logo-whatsapp" label="Chats, to find tasks" sub={count ? `${count} ${count === 1 ? 'chat' : 'chats'} chosen. Promises and plans become tasks` : 'Off. Choose the chats it may read'} onPress={() => { setFind(''); setFirst(Object.keys(chosen)); open('chats'); }} />
            <Row icon="chatbubble-ellipses-outline" label="Chats, for reply ideas" last sub={s.sees.chats ? 'On. Only the chat where you tap Suggest is read' : 'Off'} right={sw('Chats, for reply ideas', s.sees.chats, v => sees('chats', v))} />
          </View>

          <H note="With this it knows which child an email is about. It also learns from your emails and your answers.">Your family</H>
          <View style={card}>
            {(data?.people || []).map(p => <Row key={p.name} icon={p.role === 'child' ? 'happy-outline' : 'person-outline'} label={p.name} sub={[ROLES.find(r => r[0] === p.role)?.[1], ...p.notes].filter(Boolean).join(' · ') || 'Tap to tell me more'} onPress={() => { setRole(p.role || 'family'); open('person', p.name, p.notes.join('\n'), p); }} />)}
            <Row icon="add" label="Add a person" sub={data?.people?.length ? undefined : 'Start with your children'} last onPress={() => { setRole('child'); open('person'); }} />
          </View>

          <H>Alerts</H>
          <View style={card}>
            <Row icon="walk-outline" label="Tells you when it is time to leave" sub="10 minutes before you usually go, for habits only" right={sw('Tells you when it is time to leave', s.leaveAlerts, v => run('l', () => call('/settings', { leaveAlerts: v })))} />
            <Row icon="notifications-outline" label="Tells you what is open" sub="A short notification in the morning, and in the evening if something is still open or late" right={sw('Tells you what is open', s.brief !== false, v => run('b', () => call('/settings', { brief: v })))} />
            <View style={[st.row, { flexWrap: 'wrap', borderBottomWidth: 0 }]}><Ionicons name="bulb-outline" size={21} color={t.soft} /><Text style={{ color: t.ink, fontSize: 16, fontWeight: '600', flexGrow: 1 }}>Ideas a day</Text><View style={{ flexDirection: 'row', gap: 6 }}>{[0, 1, 2, 3].map(n => <Chip key={n} label={String(n)} on={s.maxSuggestions === n} onPress={() => run('m', () => call('/settings', { maxSuggestions: n }))} />)}</View></View>
          </View>

          <H>Topics in your feed</H>
          <View style={card}>
            {(s.topics || []).map(k => <Row key={k.id} label={k.name} sub={k.own ? 'Your own topic, from a news search. Tap to remove' : undefined} onPress={k.own ? () => Alert.alert(k.name, 'Remove this topic from your feed?', [{ text: 'Remove', style: 'destructive', onPress: () => run('x', () => call('/topics/remove', { id: k.id })) }, { text: 'Cancel', style: 'cancel' }]) : undefined} right={sw(k.name, k.on, v => run('x', () => call('/topics/set', { id: k.id, on: v })))} />)}
            <Row icon="add" label="Add a topic" sub="Anything: Formula 1, stock market, a team, a person" last onPress={() => open('topic')} />
          </View>

          {!s.claude.ok && <><H>Claude</H><View style={card}><Row icon="sparkles-outline" label="Claude is not answering" sub={s.claude.error} last onPress={() => setDeep(true)} /></View></>}
          <View style={[card, { marginTop: 28 }]}><Row icon={deep ? 'chevron-up' : 'chevron-down'} label={deep ? 'Hide the details' : 'Behind the scenes'} sub="What it has learned, its sources, Claude and your data" last onPress={() => setDeep(!deep)} /></View>
          {deep && <>
          <H note="It counts what repeats. Five days make a habit; less is only a guess. Tap one to fix or forget it.">What it knows about you</H>
          <View style={card}>
            {facts.map((f: Fact, i) => <Row key={f.id} label={f.text} sub={[f.status === 'fixed' ? 'You fixed this' : f.level === 'habit' ? 'Habit' : 'Guess', f.evidence].filter(Boolean).join(' · ')} last={i === facts.length - 1} onPress={() => open('fact', f.text, '', f)} />)}
            {!facts.length && <Row label="Nothing yet" sub="Use the app for a few days. Every habit it finds shows here." last />}
          </View>
          {places.length > 0 && <><Text style={{ color: t.soft, fontSize: 15, marginTop: 18, marginBottom: 8 }}>Places you stop at (kept on this phone). A place you keep going to is named by itself; tap one to change it</Text>
            <View style={card}>{places.map((p, i) => <Row key={p.id} icon="location-outline" label={p.name ? NAMES[p.name] || p.name : p.spot || p.near || 'Address not found yet'} sub={[(p.name || p.spot) && p.near, `${p.n} ${p.n === 1 ? 'visit' : 'visits'}`, p.auto && 'named by itself'].filter(Boolean).join(' · ')} last={i === places.length - 1} onPress={() => open('place', p.name ? NAMES[p.name] || p.name : '', '', p)} />)}</View></>}

          <H>News sources</H>
          <View style={card}>
            {on.map(k => { const l = s.sources.filter(x => x.topic === k); return <Row key={k} label={TOPIC[k]} sub={l.map(x => x.name + (x.ok === false || x.error ? ' (not loading)' : '')).join(', ') || 'No source yet'} />; })}
            {s.feeds.map(f => <Row key={f.url} icon="newspaper-outline" label={f.name} sub={`You added this to ${TOPIC[f.topic as Topic]}`} onPress={() => Alert.alert(f.name, undefined, [{ text: 'Remove', style: 'destructive', onPress: () => run('x', () => call('/feeds', { feeds: s.feeds.filter(x => x.url !== f.url) })) }, { text: 'Cancel', style: 'cancel' }])} />)}
            <Row icon="add" label="Add a source" sub="An RSS address" last onPress={() => open('feed')} />
          </View>

          <H>Claude</H>
          <View style={card}>
            <Row icon="sparkles-outline" label={s.claude.ok ? 'Claude is connected' : 'Claude is not answering'} sub={s.claude.ok ? `${s.claude.from ? s.claude.from + '. ' : ''}Used ${s.used} times today` : s.claude.error} />
            <Row icon="key-outline" label={s.ownKey ? 'Your own API key is in use' : 'Use your own API key instead'} last onPress={() => s.ownKey ? Alert.alert('Remove your API key?', 'It then uses your Claude sign-in again.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => run('x', () => call('/settings', { anthropicKey: '' })) }]) : open('key')} />
          </View>
          <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20, marginTop: 10 }}>Everything is stored on your own server. To think, it sends the emails, chosen chats, tasks and texts it is working on to Claude. Apple is asked for the street name of a place. Nothing goes anywhere else.</Text>

          <H>Your data</H>
          <View style={card}>
            <Row icon="download-outline" label="Save a copy of everything" onPress={() => run('x', async () => { await Share.share({ message: JSON.stringify(await api('GET', '/assistant/api/export'), null, 1) }); })} />
            <Row icon="trash-outline" label="Forget everything" red last onPress={() => Alert.alert('Forget everything?', 'All tasks, habits, places and connections of the assistant are deleted. Your chats stay. This cannot be undone.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Forget everything', style: 'destructive', onPress: () => run('x', async () => { await stopPlaces(true); await clearChosen(); await call('/forget-all', {}); look(); }) }])} />
          </View>
          </>}
        </>}
      </ScrollView>

      <Page visible={form === 'gmail'} onClose={() => setForm(null)} label="Connect Gmail">
        <Text style={{ color: t.ink, fontSize: 16, lineHeight: 24 }}>Google needs a special password for this, not your normal one.{'\n'}1. Tap the button and sign in to Google.{'\n'}2. Type Inbox as the name and tap Create.{'\n'}3. Copy the 16 letters and paste them here.</Text>
        <Btn icon="open-outline" label="Open Google app passwords" onPress={() => Linking.openURL('https://myaccount.google.com/apppasswords')} />
        <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>If Google says it is not available, switch on 2-Step Verification in your Google account first.</Text>
        {field('Gmail address', a, setA, { keyboardType: 'email-address', textContentType: 'username' })}
        {field('The 16 letters', b, setB, { secureTextEntry: true, textContentType: 'oneTimeCode' })}
        {bad}
        <Btn main label="Connect" busy={busy === 'gmail'} onPress={() => run('gmail', () => call('/connect/gmail', { user: a.trim(), pass: b }))} />
        <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>It reads new emails to find classes, tickets, bills and dates. It never sends, deletes or marks anything.</Text>
      </Page>
      <Page visible={form === 'chats'} onClose={() => setForm(null)} label="Chats, to find tasks">
        <Text style={{ color: t.ink, fontSize: 16, lineHeight: 24 }}>Switch on the chats it may read, such as family and school. It looks for what you promised, what someone needs from you, and plans with a time.</Text>
        <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>New messages of these chats go to your own server and to Claude, are read once and then deleted there. A short quote stays with the task. Switching a chat off also removes its open tasks. Leave work chats off.</Text>
        {field('Find a chat', find, setFind, { placeholder: 'Name' })}
        <View style={card}>{rooms.map((r, i) => <Row key={r.id} icon={isGroup(r) ? 'people-outline' : 'person-outline'} label={roomName(r)} sub={netOf(r) ? NETS[netOf(r)!].label : 'Private chat'} last={i === rooms.length - 1} onPress={() => flip(r.id, !(r.id in chosen))} right={sw(roomName(r), r.id in chosen, v => flip(r.id, v))} />)}{!rooms.length && <Row label="No chat with that name" last />}</View>
      </Page>
      <Page visible={form === 'ics'} onClose={() => setForm(null)} label="Add a calendar link">
        <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>Google: on calendar.google.com open Settings, tap your calendar, and copy “Secret address in iCal format”. Outlook: Settings, Calendar, Shared calendars, Publish a calendar, and copy the ICS link.</Text>
        {field('ICS address', a, setA, { keyboardType: 'url', placeholder: 'https://…' })}
        {field('Name', b, setB, { autoCapitalize: 'sentences', placeholder: 'Work' })}
        <View style={{ flexDirection: 'row', alignItems: 'center' }}><View style={{ flex: 1 }}><Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>Busy only</Text><Text style={{ color: t.soft, fontSize: 14 }}>No names, places or Join button</Text></View>{sw('Busy only', busyOnly, setBusyOnly)}</View>
        {bad}<Btn main label="Add" busy={busy === 'ics'} onPress={() => run('ics', () => call('/connect/ics', { link: a.trim(), name: b.trim(), busy: busyOnly }))} />
      </Page>
      <Page visible={form === 'topic'} onClose={() => setForm(null)} label="Add a topic">
        {field('Topic', a, setA, { autoCapitalize: 'words', autoCorrect: true, placeholder: 'Formula 1', autoFocus: true })}
        <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>News on this comes into your feed in a minute or two, with its own chip. Use a few plain words. You can switch it off or remove it here at any time.</Text>
        {bad}<Btn main label="Add" busy={busy === 'topic'} onPress={() => run('topic', () => call('/topics/add', { name: a.trim() }))} />
      </Page>
      <Page visible={form === 'feed'} onClose={() => setForm(null)} label="Add a news source">
        {field('RSS address', a, setA, { keyboardType: 'url', placeholder: 'https://…' })}{field('Name', b, setB, { autoCapitalize: 'words' })}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{on.map(k => <Chip key={k} label={TOPIC[k]} on={topic === k} onPress={() => setTopic(k)} />)}</View>
        {bad}<Btn main label="Add" busy={busy === 'feed'} onPress={() => run('feed', async () => { await call('/feeds', { feeds: [...(s?.feeds || []), { topic, name: b.trim(), url: a.trim() }] }); call('/feed/refresh', {}).catch(() => {}); })} />
      </Page>
      <Page visible={form === 'key'} onClose={() => setForm(null)} label="Your own API key">
        <Text style={{ color: t.ink, fontSize: 16, lineHeight: 24 }}>Make one at platform.claude.com and paste it here. It is paid per use, apart from your Claude plan, and stays on your server.</Text>
        {field('API key', a, setA, { secureTextEntry: true })}{bad}
        <Btn main label="Save" busy={busy === 'key'} onPress={() => run('key', () => call('/settings', { anthropicKey: a.trim() }))} />
      </Page>
      <Page visible={form === 'place'} onClose={() => setForm(null)} label={pick?.near || 'Place'}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{['home', 'office', 'school'].map(k => <Chip key={k} label={NAMES[k]} on={a === NAMES[k]} onPress={() => setA(NAMES[k])} />)}</View>
        {field('Name', a, setA, { autoCapitalize: 'sentences', placeholder: 'Swimming class' })}{bad}
        <Btn main label="Save" busy={busy === 'place'} onPress={() => run('place', async () => { const n = a.trim(), k = Object.keys(NAMES).find(x => NAMES[x].toLowerCase() === n.toLowerCase()) || n; if (!k) return; await namePlace(pick.id, k).catch(() => {}); look(); refresh(); })} />
        <Btn danger label="Forget this place" onPress={() => run('y', async () => { await namePlace(pick.id, null).catch(() => {}); look(); })} />
      </Page>
      <Page visible={form === 'person'} onClose={() => setForm(null)} label={pick ? 'About this person' : 'Add a person'}>
        {field('First name', a, setA, { autoCapitalize: 'words' })}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{ROLES.map(([k, l]) => <Chip key={k} label={l} on={role === k} onPress={() => setRole(k)} />)}</View>
        {field('What helps me recognise them: school, class, teacher, activities. One on each line', b, setB, { autoCapitalize: 'sentences', multiline: true, style: { color: t.ink, backgroundColor: t.surface, fontSize: 17, lineHeight: 24, borderRadius: 16, padding: 14, minHeight: 130, textAlignVertical: 'top' } })}
        {bad}<Btn main label="Save" busy={busy === 'person'} onPress={() => { if (!a.trim()) { setErr('Type a name first.'); return; } const me: Person = { id: pick?.id, name: a.trim(), role, notes: b.split('\n').map(x => x.trim()).filter(Boolean) }; const l = data?.people || []; run('person', () => call('/people', { people: pick ? l.map(p => (p.id === pick.id ? me : p)) : [...l, me] })); }} />
        {!!pick && <Btn danger label="Forget this person" onPress={() => run('y', () => call('/people', { people: (data?.people || []).filter(p => p.id !== pick.id) }))} />}
      </Page>
      <Page visible={form === 'fact'} onClose={() => setForm(null)} label="What it knows">
        {field('In plain words', a, setA, { autoCapitalize: 'sentences', multiline: true, style: { color: t.ink, backgroundColor: t.surface, fontSize: 17, lineHeight: 24, borderRadius: 16, padding: 14, minHeight: 90 } })}
        {!!pick?.evidence && <Text style={{ color: t.soft, fontSize: 15 }}>Why it thinks so: {pick.evidence}</Text>}{bad}
        <Btn main label="Fix it" busy={busy === 'fact'} onPress={() => run('fact', () => call('/fact', { id: pick.id, text: a.trim() }))} />
        <Btn danger label="Forget it" busy={busy === 'forget'} onPress={() => run('forget', () => call('/fact', { id: pick.id, forget: true }))} />
      </Page>
    </View>
  );
}
const st = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 13, minHeight: 58 } });
