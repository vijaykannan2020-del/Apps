// VJ: "Hey Claude" through your glasses. The iPhone hears you (glasses mic over Bluetooth), sends your
// words to Claude Code on your own Forge server, and reads the answer back in the glasses.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Easing, FlatList, Linking, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Engine from '../modules/vj-engine';
import { cleanForSpeech, EYES_NOTE, isStopWord, nativeReason, pickReply, stripWake, VOICE_NOTE, wantsEyes, WAKE_WORDS, type ForgeEvent } from './logic';

const release: { n: number } = require('./release.json');
const SERVER = 'https://vijayinbox.duckdns.org/forge/api';
const C = { bg: '#0A0A0D', card: '#15151B', line: '#24242E', text: '#F2F2F5', dim: '#8B8B99', accent: '#D97757', ok: '#5DD39E', bad: '#FF6B6B' };

type Session = { id: string; title: string; repo: string; status: string; folder?: string; updated: string };
type Repo = { full: string; private: boolean };
type Phase = 'off' | 'listening' | 'wake' | 'thinking' | 'speaking';

class ApiError extends Error { status = 0; }
async function api<T>(token: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const r = await fetch(SERVER + path, {
    method: body === undefined ? 'GET' : 'POST', signal,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new ApiError((j as { error?: string }).error || `Server said ${r.status}`); e.status = r.status; throw e; }
  return j as T;
}

export default function App() {
  return <SafeAreaProvider><Root /></SafeAreaProvider>;
}

function Root() {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState('');
  useEffect(() => { SecureStore.getItemAsync('token').then(t => { setToken(t || ''); setReady(true); }).catch(() => setReady(true)); }, []);
  const signOut = useCallback(() => { SecureStore.deleteItemAsync('token').catch(() => {}); setToken(''); }, []);
  if (!ready) return <View style={s.fill} />;
  return (
    <SafeAreaView style={s.fill}>
      <StatusBar style="light" />
      {token ? <Home token={token} signOut={signOut} /> : <SignIn onToken={t => { SecureStore.setItemAsync('token', t).catch(() => {}); setToken(t); }} />}
    </SafeAreaView>
  );
}

function SignIn({ onToken }: { onToken: (t: string) => void }) {
  const [user, setUser] = useState(''); const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const go = async () => {
    if (!user.trim() || !pass) return;
    setBusy(true); setErr('');
    try { const r = await api<{ token: string }>('', '/login', { username: user.trim(), password: pass }); onToken(r.token); }
    catch (e) { setErr((e as Error).message || 'Could not sign in.'); }
    setBusy(false);
  };
  return (
    <View style={s.pad}>
      <Text style={s.h1}>San</Text>
      <Text style={s.sub}>Sign in with your Forge login. Claude Code runs on your own server.</Text>
      <TextInput style={s.input} placeholder="Username" placeholderTextColor={C.dim} autoCapitalize="none" autoCorrect={false} value={user} onChangeText={setUser} />
      <TextInput style={s.input} placeholder="Password" placeholderTextColor={C.dim} secureTextEntry value={pass} onChangeText={setPass} onSubmitEditing={go} />
      {!!err && <Text style={s.err}>{err}</Text>}
      <Pressable style={[s.btn, (!user.trim() || !pass) && { opacity: 0.4 }]} onPress={go} disabled={busy}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Sign in</Text>}
      </Pressable>
    </View>
  );
}

function Home({ token, signOut }: { token: string; signOut: () => void }) {
  const [phase, setPhase] = useState<Phase>('off');
  const [heard, setHeard] = useState(''); const [reply, setReply] = useState('');
  const [note, setNote] = useState(''); const [mic, setMic] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [picker, setPicker] = useState(false);
  const sessionRef = useRef<Session | null>(null); sessionRef.current = session;
  const busy = useRef(false); const abort = useRef<AbortController | null>(null);
  const followUp = useRef(false);
  const [eyes, setEyes] = useState('unavailable');

  // Glasses camera: status, and the link Meta AI opens after "Connect" or after allowing the camera.
  useEffect(() => {
    if (!Engine) return;
    const refresh = () => { Engine!.glassesStatus().then(setEyes).catch(() => {}); };
    const onUrl = (url?: string | null) => { if (url && url.includes('metaWearablesAction')) Engine!.handleUrl(url).then(refresh).catch(() => {}); };
    refresh();
    Linking.getInitialURL().then(onUrl).catch(() => {});
    const a = Linking.addEventListener('url', e => onUrl(e.url));
    const b = AppState.addEventListener('change', st => { if (st === 'active') setTimeout(refresh, 800); });
    return () => { a.remove(); b.remove(); };
  }, []);
  const connectEyes = () => { Engine?.connectGlasses().catch(e => setReply(nativeReason((e as Error).message))); };

  useEffect(() => { AsyncStorage.getItem('session').then(v => { if (v) setSession(JSON.parse(v)); }).catch(() => {}); }, []);
  const choose = (x: Session) => { setSession(x); AsyncStorage.setItem('session', JSON.stringify(x)).catch(() => {}); setPicker(false); };

  // What the native ears last reported, and a safety net for build 4: there the ears can stay stuck in
  // "speaking" after a reply, so the wake name is never heard again. If they are still "speaking" well after
  // the sentence should have ended, put them back to listening from here.
  const nativeState = useRef('off');
  const unstick = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speakOut = useCallback((spoken: string) => {
    if (!Engine) return;
    Engine.speak(spoken);
    if (unstick.current) clearTimeout(unstick.current);
    const ms = Math.max(3000, 1800 + spoken.split(/\s+/).length * 430);
    unstick.current = setTimeout(() => {
      if (!Engine || nativeState.current !== 'speaking') return;
      if (followUp.current && !busy.current) { followUp.current = false; Engine.listenNow(); return; }
      try { Engine.stop(); Engine.start(WAKE_WORDS); } catch {}
    }, ms);
  }, []);
  const say = useCallback((text: string) => { setReply(text); speakOut(cleanForSpeech(text)); }, [speakOut]);

  const ask = useCallback(async (text: string) => {
    if (isStopWord(text)) {
      Engine?.stopSpeaking(); abort.current?.abort();
      const cur = sessionRef.current;
      if (busy.current && cur) api(token, `/sessions/${cur.id}/stop`, {}).catch(() => {});
      return;
    }
    const cur = sessionRef.current;
    if (!cur) { say('Pick a project in the San app first.'); return; }
    if (busy.current) { say('Still working on your last request. Say stop to cancel it.'); return; }
    busy.current = true; setPhase('thinking'); setNote('');
    const ac = new AbortController(); abort.current = ac;
    const slow = setTimeout(() => { speakOut('Working on it.'); }, 14000);
    try {
      const before = await api<{ seq: number; status: string }>(token, `/sessions/${cur.id}`, undefined, ac.signal);
      if (before.status === 'running') { say('That project is still busy with an earlier request.'); return; }
      let images: { data: string }[] | undefined;
      if (wantsEyes(text)) {
        setNote('Looking…');
        try { images = [{ data: await Engine!.takePhoto() }]; }
        catch (e) { clearTimeout(slow); say(nativeReason((e as Error).message)); return; }
        setNote('');
      }
      await api(token, `/sessions/${cur.id}/message`, { text: `${text}\n\n${images ? EYES_NOTE + ' ' : ''}${VOICE_NOTE}`, agent: 'claude', mode: 'agent', images }, ac.signal);
      let after = before.seq || 0; const all: ForgeEvent[] = []; let done = false;
      const started = Date.now();
      while (!done && Date.now() - started < 30 * 60 * 1000) {
        const r = await api<{ status: string; events: ForgeEvent[] }>(token, `/sessions/${cur.id}/events?after=${after}`, undefined, ac.signal);
        for (const e of r.events) {
          after = Math.max(after, e.v ?? e.i ?? after);
          if (!all.some(x => x.id === e.id)) all.push(e);
          if (e.kind === 'tool' && e.label) setNote(e.label);
          if (e.kind === 'done') done = true;
        }
      }
      clearTimeout(slow);
      followUp.current = true;
      say(done ? pickReply(all) : 'That is taking a long time. Check Forge for the result.');
    } catch (e) {
      clearTimeout(slow);
      const err = e as ApiError;
      if (err.name === 'AbortError') { setPhase(Engine?.isRunning() ? 'listening' : 'off'); return; }
      if (err.status === 401) { say('Please sign in again in the San app.'); signOut(); return; }
      say(err.message || 'I could not reach your server.');
    } finally { clearTimeout(slow); busy.current = false; setNote(''); }
  }, [token, say, speakOut, signOut]);

  useEffect(() => {
    if (!Engine) return;
    const subs = [
      Engine.addListener('onState', e => {
        nativeState.current = e.state;
        if (e.state === 'wake') { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); setHeard(''); }
        if (busy.current && (e.state === 'listening' || e.state === 'off')) { setPhase('thinking'); return; }
        setPhase(e.state as Phase);
        setMic(Engine!.micName());
      }),
      Engine.addListener('onPartial', e => setHeard(e.text)),
      Engine.addListener('onUtterance', e => { const t = stripWake(e.text); if (!t) return; setHeard(t); ask(t); }),
      // After an answer, take one follow-up sentence without the wake phrase.
      Engine.addListener('onSpeakDone', () => { if (followUp.current) { followUp.current = false; Engine!.listenNow(); } }),
    ];
    return () => subs.forEach(x => x.remove());
  }, [ask]);

  const toggle = async () => {
    if (!Engine) return;
    if (phase !== 'off') { abort.current?.abort(); Engine.stop(); setPhase('off'); return; }
    if (!(await Engine.requestPermission())) { setReply('Allow Microphone and Speech Recognition for San in iPhone Settings, then try again.'); return; }
    try { Engine.start(WAKE_WORDS); setMic(Engine.micName()); } catch (e) { setReply((e as Error).message); }
  };

  const label = phase === 'off' ? 'Tap to start listening' : phase === 'listening' ? 'Say “Hey Sangu”' : phase === 'wake' ? 'Listening…' : phase === 'thinking' ? (note || 'Thinking…') : 'Speaking';
  if (!Engine) return <View style={s.pad}><Text style={s.err}>This build is missing its listening part. Install the newest TestFlight build.</Text></View>;
  return (
    <View style={s.pad}>
      <View style={s.top}>
        <Pressable style={s.chip} onPress={() => setPicker(true)}>
          <Text style={s.chipText} numberOfLines={1}>{session ? session.title : 'Pick a project'}</Text>
          {!!session && <Text style={s.chipSub} numberOfLines={1}>{session.repo.split('/')[1]}{session.folder ? ` · ${session.folder}` : ''}</Text>}
        </Pressable>
        <Pressable onPress={signOut} hitSlop={12}><Text style={s.link}>Sign out</Text></Pressable>
      </View>
      <View style={s.center}>
        <Orb phase={phase} onPress={phase === 'off' ? toggle : () => Engine!.listenNow()} />
        <Text style={s.state} numberOfLines={2}>{label}</Text>
        {phase !== 'off' && !!mic && <Text style={s.mic}>Hearing through {mic}</Text>}
      </View>
      <View style={s.cards}>
        {!!heard && <View style={s.card}><Text style={s.cardLabel}>You</Text><Text style={s.cardText} numberOfLines={3}>{heard}</Text></View>}
        {!!reply && <View style={s.card}><Text style={[s.cardLabel, { color: C.accent }]}>Claude</Text><Text style={s.cardText} numberOfLines={6}>{reply}</Text></View>}
      </View>
      <Pressable style={[s.btn, phase !== 'off' && s.btnOff]} onPress={toggle}>
        <Text style={s.btnText}>{phase === 'off' ? 'Start' : 'Stop listening'}</Text>
      </Pressable>
      {eyes !== 'registered' && (
        <Pressable style={s.eyes} onPress={connectEyes}>
          <Text style={s.eyesText}>{eyes === 'registering' ? 'Finish connecting in the Meta AI app…' : 'Connect glasses camera'}</Text>
          <Text style={s.chipSub}>So Claude can see what you see. Needs Developer Mode on in the Meta AI app.</Text>
        </Pressable>
      )}
      <Text style={s.foot}>Ears on{eyes === 'registered' ? ' · eyes on' : ''} · v1.{release.n}</Text>
      <Picker open={picker} token={token} onClose={() => setPicker(false)} onPick={choose} />
    </View>
  );
}

function Orb({ phase, onPress }: { phase: Phase; onPress: () => void }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    a.stopAnimation(); a.setValue(0);
    if (phase === 'off') return;
    const ms = phase === 'wake' ? 500 : phase === 'thinking' ? 900 : phase === 'speaking' ? 700 : 2200;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(a, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(a, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [phase, a]);
  const color = phase === 'off' ? C.line : phase === 'wake' ? C.ok : C.accent;
  return (
    <Pressable onPress={onPress} style={s.orbWrap}>
      <Animated.View style={[s.halo, { backgroundColor: color, opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.08, 0.28] }), transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }] }]} />
      <View style={[s.orb, { backgroundColor: color }]} />
    </Pressable>
  );
}

function Picker({ open, token, onClose, onPick }: { open: boolean; token: string; onClose: () => void; onPick: (x: Session) => void }) {
  const [chats, setChats] = useState<Session[]>([]); const [repos, setRepos] = useState<Repo[]>([]);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  useEffect(() => {
    if (!open) return;
    setErr('');
    api<Session[]>(token, '/sessions').then(setChats).catch(e => setErr(e.message));
    api<Repo[]>(token, '/repos').then(setRepos).catch(() => {});
  }, [open, token]);
  const create = async (repo: string) => {
    setBusy(repo); setErr('');
    try { onPick(await api<Session>(token, '/sessions', { repo, title: 'Glasses', agent: 'claude' })); }
    catch (e) { setErr((e as Error).message); }
    setBusy('');
  };
  type Row = { key: string; head?: string; chat?: Session; repo?: Repo };
  const rows: Row[] = [
    ...(chats.length ? [{ key: 'h1', head: 'Your Forge chats' }] : []), ...chats.map(c => ({ key: c.id, chat: c })),
    ...(repos.length ? [{ key: 'h2', head: 'Start a new chat on' }] : []), ...repos.map(r => ({ key: 'r' + r.full, repo: r })),
  ];
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[s.fill, { padding: 20 }]}>
        <View style={s.top}><Text style={s.h2}>Project</Text><Pressable onPress={onClose} hitSlop={12}><Text style={s.link}>Close</Text></Pressable></View>
        {!!err && <Text style={s.err}>{err}</Text>}
        <FlatList data={rows} keyExtractor={r => r.key} renderItem={({ item }) => item.head ? <Text style={s.head}>{item.head}</Text> : item.chat ? (
          <Pressable style={s.row} onPress={() => onPick(item.chat!)}>
            <Text style={s.rowText} numberOfLines={1}>{item.chat.title}</Text>
            <Text style={s.rowSub} numberOfLines={1}>{item.chat.repo}{item.chat.folder ? ` · ${item.chat.folder}` : ''}</Text>
          </Pressable>
        ) : (
          <Pressable style={s.row} onPress={() => create(item.repo!.full)} disabled={!!busy}>
            <Text style={s.rowText} numberOfLines={1}>{item.repo!.full.split('/')[1]}</Text>
            {busy === item.repo!.full ? <ActivityIndicator color={C.dim} /> : <Text style={s.rowSub}>{item.repo!.private ? 'Private' : 'Public'}</Text>}
          </Pressable>
        )} />
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: C.bg },
  pad: { flex: 1, backgroundColor: C.bg, paddingHorizontal: 22, paddingTop: 12, paddingBottom: 8 },
  h1: { color: C.text, fontSize: 34, fontWeight: '700', marginTop: 60 },
  h2: { color: C.text, fontSize: 22, fontWeight: '700' },
  sub: { color: C.dim, fontSize: 16, lineHeight: 22, marginTop: 8, marginBottom: 28 },
  input: { backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 14, color: C.text, fontSize: 17, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 12 },
  btn: { backgroundColor: C.accent, borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginTop: 8 },
  btnOff: { backgroundColor: C.card, borderColor: C.line, borderWidth: 1 },
  btnText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  err: { color: C.bad, fontSize: 15, marginBottom: 8 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  chip: { flexShrink: 1, backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9 },
  chipText: { color: C.text, fontSize: 15, fontWeight: '600' },
  chipSub: { color: C.dim, fontSize: 12, marginTop: 1 },
  link: { color: C.dim, fontSize: 15 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  orbWrap: { width: 220, height: 220, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 190, height: 190, borderRadius: 95 },
  orb: { width: 120, height: 120, borderRadius: 60 },
  state: { color: C.text, fontSize: 22, fontWeight: '600', marginTop: 10, textAlign: 'center' },
  mic: { color: C.dim, fontSize: 13, marginTop: 6 },
  cards: { gap: 10, marginBottom: 12 },
  card: { backgroundColor: C.card, borderRadius: 16, padding: 14 },
  cardLabel: { color: C.dim, fontSize: 12, fontWeight: '600', marginBottom: 4 },
  cardText: { color: C.text, fontSize: 16, lineHeight: 22 },
  eyes: { borderColor: C.line, borderWidth: 1, borderRadius: 16, padding: 14, marginTop: 10 },
  eyesText: { color: C.text, fontSize: 15, fontWeight: '600', marginBottom: 2 },
  foot: { color: C.dim, fontSize: 12, textAlign: 'center', marginTop: 10 },
  head: { color: C.dim, fontSize: 13, fontWeight: '600', marginTop: 22, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 14, borderBottomColor: C.line, borderBottomWidth: StyleSheet.hairlineWidth },
  rowText: { color: C.text, fontSize: 17, flexShrink: 1 },
  rowSub: { color: C.dim, fontSize: 13, flexShrink: 1 },
});
