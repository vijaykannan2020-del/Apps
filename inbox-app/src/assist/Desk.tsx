// Recordings: what the Galaxy Watch on the desk (or this phone) heard, as a short summary. What you must do from it goes to Today
// like anything from an email or a chat. The server does the listening (Sarvam) and the reading (Claude).
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { api, S } from '@/lib/matrix';
import { openTask } from '@/lib/layout';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { Btn, Card, dayName, Head, Note, Title } from './bits';
import { Press } from './motion';
import { useAssist } from './store';

const P = '/assistant/api/desk';
export type Rec = { id: string; at: number; ms: number; from: 'watch' | 'phone'; status: 'queued' | 'reading' | 'done' | 'failed'; error: string; title: string; summary: string; tasks: string[] };
type View_ = { sarvam: boolean; watches: { id: string; name: string; at: number }[]; recordings: Rec[] };
type One = Rec & { turns: { who: string; s: number; text: string }[] };

const clock = (n: number) => new Date(n).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const length = (ms: number) => { const s = Math.round(ms / 1000); return s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min` : s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`; };
const mmss = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const errOf = (e: any) => (e?.status === 404 ? 'Your server does not have recordings yet. It updates itself within a few minutes.' : e?.message || 'No connection. Try again.');

let cache: View_ | null = null;
function useDesk() {
  const [v, setV] = useState<View_ | null>(cache), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setBusy(true); try { cache = await api('GET', P); setV(cache); setErr(''); } catch (e: any) { setErr(errOf(e)); } setBusy(false); }, []);
  useFocusEffect(useCallback(() => { load(); const h = setInterval(load, 10e3); return () => clearInterval(h); }, [load]));
  return { v, setV: (x: View_) => { cache = x; setV(x); }, err, busy, load };
}

/** Record on the phone: tap to start, tap to stop; it goes to your server like a watch recording. */
function Recorder({ onSent }: { onSent: () => void }) {
  const t = useTheme(), rec = useAudioRecorder(RecordingPresets.HIGH_QUALITY), st = useAudioRecorderState(rec, 250);
  const [on, setOn] = useState(false), [sending, setSending] = useState(false), started = useRef(0);
  async function start() {
    const p = await requestRecordingPermissionsAsync(); if (!p.granted) { Alert.alert('Microphone', 'Allow microphone access for Inbox in Settings to record.'); return; }
    await setAudioModeAsync({ allowsRecording: true, allowsBackgroundRecording: true, playsInSilentMode: true });
    await rec.prepareToRecordAsync(); rec.record(); started.current = Date.now(); setOn(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }
  async function stop() {
    const ms = st.durationMillis || Date.now() - started.current;
    await rec.stop(); setOn(false); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await setAudioModeAsync({ allowsRecording: false, allowsBackgroundRecording: false, playsInSilentMode: true }).catch(() => {});
    if (!rec.uri || ms < 1500) return;
    setSending(true);
    try {
      const blob = await (await fetch(rec.uri)).blob();
      const r = await fetch(`${S.server}${P}/upload`, { method: 'POST', headers: { Authorization: 'Bearer ' + S.token, 'Content-Type': 'audio/mp4', 'X-Started-At': String(started.current), 'X-Duration-Ms': String(Math.round(ms)) }, body: blob });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Upload failed');
      onSent();
    } catch (e: any) { Alert.alert('Could not send the recording', `${e.message || ''}\nIt is still on this phone until you record again.`); }
    setSending(false);
  }
  return (
    <Press deep={0.97} onPress={on ? stop : start} disabled={sending} accessibilityRole="button" accessibilityLabel={on ? 'Stop recording' : 'Record on this phone'}
      style={{ backgroundColor: t.surface, borderRadius: 26, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: on ? 'rgba(255,77,77,0.18)' : '#FF4D4D', alignItems: 'center', justifyContent: 'center' }}>
        {sending ? <ActivityIndicator color="#fff" /> : on ? <View style={{ width: 18, height: 18, borderRadius: 4, backgroundColor: '#FF4D4D' }} /> : <Ionicons name="mic" size={24} color="#fff" />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: on ? 28 : 18 }}>{on ? mmss(st.durationMillis || 0) : sending ? 'Sending…' : 'Record on this phone'}</Text>
        <Text style={{ color: t.soft, fontSize: 14 }}>{on ? 'Tap to stop. It keeps going if you lock the phone.' : 'Or tap the red button on your watch'}</Text>
      </View>
    </Press>
  );
}

function Status({ r }: { r: Rec }) {
  const t = useTheme();
  if (r.status === 'done') return <Text style={{ color: t.soft, fontSize: 13 }}>{clock(r.at)} · {length(r.ms)}{r.tasks.length ? ` · ${r.tasks.length} on Today` : ''}</Text>;
  if (r.status === 'failed') return <Text numberOfLines={2} style={{ color: t.red, fontSize: 13 }}>{r.error || 'Could not finish'}</Text>;
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><ActivityIndicator size="small" color={t.soft} /><Text style={{ color: t.soft, fontSize: 13 }}>{r.status === 'reading' ? 'Listening and writing the summary…' : r.error ? `Will try again · ${r.error}` : 'Waiting its turn…'}</Text></View>;
}

export function DeskPage({ tab }: { tab?: boolean } = {}) {
  const t = useTheme(), ins = useSafeAreaInsets(), { v, setV, err, busy, load } = useDesk();
  const [code, setCode] = useState(''), [key, setKey] = useState(''), [saving, setSaving] = useState('');
  const list = v?.recordings || [];
  async function send(what: string, path: string, body: object) { setSaving(what); try { setV(await api('POST', P + path, body)); return true; } catch (e: any) { Alert.alert('Not done', errOf(e)); return false; } finally { setSaving(''); } }
  return (
    <ScrollView contentInsetAdjustmentBehavior={tab ? 'never' : 'automatic'} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={busy && !!v} onRefresh={load} />}
      style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingLeft: 16 + ins.left, paddingRight: 16 + ins.right, paddingBottom: tab ? 120 : 48, gap: 12, width: '100%', maxWidth: 680, alignSelf: 'center' }}>
      {tab && <Head title="Recordings" sub="From your watch and this phone" />}
      <Recorder onSent={load} />
      {!!err && <Card><Note t={t} text={err} /></Card>}
      {v && !v.sarvam && <Card><Note t={t} text="Add your Sarvam key below once. Until then recordings wait on your server." /></Card>}
      {v && !list.length && <Text style={{ color: t.soft, fontSize: 16, lineHeight: 23, marginTop: 12, marginHorizontal: 4 }}>No recordings yet. Each one shows here as a short summary, and what you need to do lands on Today.</Text>}
      {list.map((r, i) => {
        const day = dayName(r.at), head = i === 0 || dayName(list[i - 1].at) !== day;
        return (<View key={r.id} style={{ gap: 8 }}>
          {head && <Text accessibilityRole="header" style={{ color: t.soft, fontSize: 15, fontWeight: '600', marginLeft: 4, marginTop: 8 }}>{day}</Text>}
          <Press deep={0.985} onPress={() => router.push({ pathname: '/recording/[id]', params: { id: r.id } })} accessibilityRole="button"
            style={{ backgroundColor: t.surface, borderRadius: 22, padding: 16, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name={r.from === 'watch' ? 'watch-outline' : 'phone-portrait-outline'} size={16} color={t.soft} />
              <Text numberOfLines={1} style={{ flex: 1, color: t.ink, fontSize: 17, fontWeight: '600' }}>{r.title || (r.status === 'failed' ? 'Recording' : 'New recording')}</Text>
              <Ionicons name="chevron-forward" size={16} color={t.soft} />
            </View>
            {!!r.summary && <Text numberOfLines={3} style={{ color: t.ink, opacity: 0.85, fontSize: 15, lineHeight: 21 }}>{r.summary}</Text>}
            <Status r={r} />
          </Press>
        </View>);
      })}

      <Title>Desk recorder</Title>
      <Card style={{ padding: 16, gap: 12 }}>
        <Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>Watch</Text>
        {(v?.watches || []).map(w => (
          <View key={w.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="watch-outline" size={20} color={t.ink} /><Text style={{ flex: 1, color: t.ink, fontSize: 15 }}>{w.name} · connected {dayName(w.at).toLowerCase()}</Text>
            <Pressable hitSlop={8} onPress={() => Alert.alert('Disconnect this watch?', 'It will not be able to send recordings until you connect it again.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Disconnect', style: 'destructive', onPress: () => { send('watch', '/forget', { id: w.id }); } }])}><Text style={{ color: t.red, fontSize: 15 }}>Remove</Text></Pressable>
          </View>))}
        <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>{v?.watches.length ? 'To connect another watch, open Desk Recorder on it and type the code it shows.' : 'Open Desk Recorder on the watch. It shows a 6-digit code: type it here.'}</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <TextInput value={code} onChangeText={x => setCode(x.replace(/\D/g, '').slice(0, 6))} placeholder="Code from the watch" placeholderTextColor={t.soft} keyboardType="number-pad"
            style={{ flex: 1, backgroundColor: t.fill, color: t.ink, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, fontSize: 18, letterSpacing: 2 }} />
          <Btn main label="Connect" busy={saving === 'code'} onPress={async () => { if (code.length !== 6) return; if (await send('code', '/claim', { code, name: 'Galaxy Watch' })) { setCode(''); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); } }} />
        </View>
      </Card>
      <Card style={{ padding: 16, gap: 12 }}>
        <Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>Sarvam (English and Tamil)</Text>
        <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>{v?.sarvam ? 'Connected. Recordings are turned into English, with who said what.' : 'Make a free account at dashboard.sarvam.ai, copy your API key and paste it here. It is kept on your server only.'}</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <TextInput value={key} onChangeText={setKey} placeholder={v?.sarvam ? 'Paste a new key to change it' : 'Sarvam API key'} placeholderTextColor={t.soft} secureTextEntry autoCapitalize="none" autoCorrect={false}
            style={{ flex: 1, backgroundColor: t.fill, color: t.ink, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15 }} />
          <Btn main label="Save" busy={saving === 'key'} onPress={async () => { if (key.trim() && (await send('key', '/key', { key: key.trim() }))) setKey(''); }} />
        </View>
      </Card>
      <Text style={{ color: t.soft, fontSize: 13, lineHeight: 18, marginHorizontal: 4 }}>Recordings and their text stay on your own server. Ask people before you record a meeting.</Text>
    </ScrollView>
  );
}

function Player({ id }: { id: string }) {
  const t = useTheme(), player = useAudioPlayer({ uri: `${S.server}${P}/audio?id=${id}`, headers: { Authorization: 'Bearer ' + S.token } }), st = useAudioPlayerStatus(player);
  const total = (st.duration || 0) * 1000, pos = (st.currentTime || 0) * 1000;
  useEffect(() => () => { try { player.pause(); } catch {} }, [player]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel={st.playing ? 'Pause' : 'Play the recording'} onPress={() => { if (st.playing) player.pause(); else { if (total && pos >= total - 300) player.seekTo(0); player.play(); } }}
        style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={st.playing ? 'pause' : 'play'} size={20} color={t.bg} style={{ marginLeft: st.playing ? 0 : 2 }} />
      </Pressable>
      <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: t.fill }}><View style={{ height: 4, borderRadius: 2, backgroundColor: t.ink, width: `${total ? Math.min(100, (pos / total) * 100) : 0}%` }} /></View>
      <Text style={{ color: t.soft, fontSize: 13, minWidth: 44, textAlign: 'right' }}>{mmss(st.playing || pos ? pos : total)}</Text>
    </View>
  );
}

/** One recording: summary, the things on Today that came from it, the recording and what was said. */
export function RecordingSheet({ id }: { id: string }) {
  const t = useTheme(), { data } = useAssist(), [r, setR] = useState<One | null>(null), [err, setErr] = useState(''), [all, setAll] = useState(false);
  const load = useCallback(async () => { try { setR(await api('GET', `${P}/one?id=${encodeURIComponent(id)}`)); setErr(''); } catch (e: any) { setErr(errOf(e)); } }, [id]);
  useEffect(() => { const first = setTimeout(load, 0), h = setInterval(() => { if (r?.status !== 'done') load(); }, 8e3); return () => { clearTimeout(first); clearInterval(h); }; }, [load, r?.status]);
  if (!r) return <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>{err ? <Text style={{ color: t.soft, fontSize: 16 }}>{err}</Text> : <ActivityIndicator color={t.soft} />}</View>;
  const tasks = (data?.tasks || []).filter(x => r.tasks.includes(x.id)), turns = all ? r.turns : r.turns.slice(0, 12);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 14 }}>
      <Text style={{ color: t.soft, fontSize: 14 }}>{dayName(r.at)}, {clock(r.at)} · {length(r.ms)} · {r.from === 'watch' ? 'Watch' : 'Phone'}</Text>
      <Text accessibilityRole="header" style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 26, lineHeight: 31 }}>{r.title || 'Recording'}</Text>
      {r.status !== 'done' && <Card style={{ padding: 16, gap: 10 }}><Status r={r} />{r.status === 'failed' && <Btn label="Try again" icon="refresh" onPress={async () => { try { await api('POST', P + '/retry', { id: r.id }); load(); } catch (e: any) { Alert.alert('Not done', errOf(e)); } }} />}</Card>}
      {!!r.summary && <Card style={{ padding: 16 }}><Text style={{ color: t.ink, fontSize: 17, lineHeight: 25 }}>{r.summary}</Text></Card>}
      {r.status === 'done' && <>
        <Title>For you</Title>
        <Card>{tasks.length ? tasks.map((x, i) => (
          <Pressable key={x.id} onPress={() => openTask(x.id)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: i === tasks.length - 1 ? 0 : 0.5, borderBottomColor: t.line }}>
            <Ionicons name={x.status === 'open' ? 'ellipse-outline' : 'checkmark-circle'} size={22} color={x.status === 'open' ? t.soft : t.accent} />
            <View style={{ flex: 1 }}><Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>{x.title}</Text>{!!x.due && <Text style={{ color: t.soft, fontSize: 13 }}>{dayName(x.due)}</Text>}</View>
            <Ionicons name="chevron-forward" size={16} color={t.soft} />
          </Pressable>)) : <Note t={t} text={r.tasks.length ? 'Done or moved to History.' : 'Nothing to do from this one.'} />}</Card>
      </>}
      <Card style={{ padding: 16 }}><Player id={r.id} /></Card>
      {r.turns.length > 0 && <>
        <Title>What was said</Title>
        <Card style={{ paddingHorizontal: 16 }}>{turns.map((x, i) => (
          <View key={i} style={{ paddingVertical: 11, borderBottomWidth: i === turns.length - 1 ? 0 : 0.5, borderBottomColor: t.line, gap: 2 }}>
            <Text style={{ color: t.soft, fontSize: 13, fontWeight: '600' }}>{x.who} · {mmss(x.s * 1000)}</Text>
            <Text style={{ color: t.ink, fontSize: 15, lineHeight: 21 }}>{x.text}</Text>
          </View>))}</Card>
        {!all && r.turns.length > turns.length && <Btn label={`Show all ${r.turns.length}`} onPress={() => setAll(true)} />}
      </>}
      <Btn danger label="Delete recording" icon="trash-outline" onPress={() => Alert.alert('Delete this recording?', 'The summary, text and sound are removed from your server. Things already on Today stay.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { try { await api('POST', P + '/delete', { id: r.id }); cache = null; router.back(); } catch (e: any) { Alert.alert('Not done', errOf(e)); } } }])} />
    </ScrollView>
  );
}
