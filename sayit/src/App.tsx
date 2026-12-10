import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated, AppState, Easing, FlatList, Linking, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NativeEngine from '../modules/sayit-engine';
import { Component, type ReactNode } from 'react';

const Engine = NativeEngine!;
const release: { n: number } = require('./release.json');
let fatal = '';
const g: any = globalThis as any;
if (g.ErrorUtils?.setGlobalHandler) {
  const prev = g.ErrorUtils.getGlobalHandler?.();
  g.ErrorUtils.setGlobalHandler((e: any, isFatal: boolean) => {
    fatal = String(e?.stack ?? e?.message ?? e);
    if (!isFatal && prev) prev(e, isFatal);
  });
}

class Boundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(e: any) { return { error: String(e?.stack ?? e?.message ?? e) }; }
  render() {
    const err = this.state.error || fatal;
    if (!err) return this.props.children;
    return (
      <View style={{ flex: 1, backgroundColor: '#0A0A0D', padding: 24, paddingTop: 80 }}>
        <Text style={{ color: '#FF5A5F', fontSize: 17, fontWeight: '600', marginBottom: 12 }}>SayIt hit an error</Text>
        <Text selectable style={{ color: '#F4F4F6', fontSize: 12 }}>{err.slice(0, 1500)}</Text>
      </View>
    );
  }
}

const C = {
  bg: '#0A0A0D',
  card: 'rgba(255,255,255,0.06)',
  line: 'rgba(255,255,255,0.08)',
  text: '#F4F4F6',
  dim: 'rgba(244,244,246,0.5)',
  accent: '#4DD99E',
  rec: '#FF5A5F',
};

type Phase = 'loading' | 'idle' | 'recording' | 'transcribing' | 'copied' | 'error';
type Clip = { id: string; text: string; at: number };

const BARS = 36;
const SILENCE_MS = 1800;

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Boundary>
        {NativeEngine ? <Main /> : (
          <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
            <Text style={{ color: C.rec, textAlign: 'center' }}>The speech engine is missing from this build.</Text>
          </View>
        )}
      </Boundary>
    </SafeAreaProvider>
  );
}

function Main() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [message, setMessage] = useState('Getting the speech model ready…');
  const [lastText, setLastText] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0));
  const [history, setHistory] = useState<Clip[]>([]);
  const [autoStop, setAutoStop] = useState(true);
  const [showSettings, setShowSettings] = useState(false);

  const phaseRef = useRef<Phase>('loading');
  const bgRef = useRef(false); // true while the shortcut is recording in the background
  const pendingStart = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoStopRef = useRef(true);
  const go = (p: Phase) => { phaseRef.current = p; setPhase(p); };

  // Load saved settings + history, then the model.
  useEffect(() => {
    (async () => {
      try {
        const [h, a] = await Promise.all([AsyncStorage.getItem('history'), AsyncStorage.getItem('autoStop')]);
        if (h) setHistory(JSON.parse(h));
        if (a !== null) { setAutoStop(a === '1'); autoStopRef.current = a === '1'; Engine.setAutoStop(a === '1'); }
      } catch {}
      mergeClips();
    })();
    const kick = setTimeout(load, 600);
    return () => clearTimeout(kick);
  }, []);

  // Loads the model for the chosen language (downloads it the first time, with progress).
  const loadTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const load = () => {
    if (!bgRef.current) go('loading');
    setMessage('Loading…');
    const t0 = Date.now();
    if (loadTimer.current) clearInterval(loadTimer.current);
    loadTimer.current = setInterval(() => {
      const p = Engine.downloadProgress?.() ?? -1;
      if (p >= 0) setMessage(`Downloading the ${(Engine.getLanguage?.() ?? 'en') === 'en' ? 'English' : 'Whisper'} model — first time only · ${Math.round(p * 100)}%`);
      else if (Date.now() - t0 > 4000) setMessage((Engine.getLanguage?.() ?? 'en') === 'en'
        ? 'Downloading the speech model — first time only, about a minute on Wi-Fi…'
        : 'Getting Whisper ready — the first time takes a few minutes…');
    }, 300);
    const done = () => { if (loadTimer.current) { clearInterval(loadTimer.current); loadTimer.current = null; } };
    Engine.prepare()
      .then(() => {
        done();
        if (!bgRef.current) go('idle');
        if (pendingStart.current) { pendingStart.current = false; start(); }
      })
      .catch((e) => { done(); setMessage(`Couldn't load the speech model. ${String(e?.message ?? e)}`); go('error'); });
  };

  const [language, setLanguageState] = useState(Engine.getLanguage?.() ?? 'en');
  const setLanguage = (l: string) => {
    if (l === language) return;
    if (!Engine.setLanguage) return; // older app build without Whisper
    Engine.setLanguage(l);
    setLanguageState(l);
    load();
  };

  // Dictations the shortcut finished while SayIt was in the background.
  const mergeClips = () => {
    const clips = Engine.takeClips();
    if (!clips.length) return;
    setHistory((prev) => {
      const add = clips.map((c, i) => ({ id: `${c.at}-${i}`, text: c.text, at: c.at })).reverse();
      const list = [...add, ...prev].slice(0, 50);
      AsyncStorage.setItem('history', JSON.stringify(list)).catch(() => {});
      return list;
    });
  };

  const saveHistory = (list: Clip[]) => {
    setHistory(list);
    AsyncStorage.setItem('history', JSON.stringify(list)).catch(() => {});
  };

  const start = useCallback(async () => {
    if (!(await Engine.requestPermission())) {
      setMessage('Microphone is off. Turn it on in Settings › SayIt.'); go('error'); return;
    }
    try { Engine.start(); } catch (e: any) { setMessage(String(e?.message ?? e)); go('error'); return; }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    go('recording');
    const t0 = Date.now();
    let heard = false;
    let quietSince = 0;
    setLevels(Array(BARS).fill(0));
    timer.current = setInterval(() => {
      const lvl = Engine.level();
      const now = Date.now();
      setElapsed(now - t0);
      setLevels((prev) => [...prev.slice(1), lvl]);
      if (!autoStopRef.current) return;
      if (lvl > 0.28) { heard = true; quietSince = 0; }
      else if (heard) {
        if (!quietSince) quietSince = now;
        else if (now - quietSince > SILENCE_MS) stop();
      }
    }, 50);
  }, []);

  const stop = useCallback(async () => {
    if (phaseRef.current !== 'recording') return;
    if (timer.current) { clearInterval(timer.current); timer.current = null; }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    go('transcribing');
    try {
      const text = await Engine.stopAndTranscribe();
      if (!text) { setMessage("Didn't catch that — try again."); go('error'); return; }
      await copy(text);
      setHistory((prev) => {
        const list = [{ id: String(Date.now()), text, at: Date.now() }, ...prev].slice(0, 50);
        AsyncStorage.setItem('history', JSON.stringify(list)).catch(() => {});
        return list;
      });
    } catch (e: any) {
      setMessage(`Transcription failed. ${String(e?.message ?? e)}`); go('error');
    }
  }, []);

  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text);
    setLastText(text);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    go('copied');
  };

  const toggle = useCallback(() => {
    if (bgRef.current || Engine.isBackgroundRecording()) { Engine.stopBackground(); return; }
    switch (phaseRef.current) {
      case 'recording': stop(); break;
      case 'transcribing': break;
      case 'loading': pendingStart.current = true; break;
      default: start();
    }
  }, [start, stop]);

  // Triggers: the "Dictate with SayIt" shortcut (Action Button, Back Tap, Control Center, Siri) and sayit://dictate links.
  useEffect(() => {
    const check = () => { if (Engine.consumePending()) toggle(); };
    check();
    const sub1 = Engine.addListener('onToggle', toggle);
    const sub2 = AppState.addEventListener('change', (s) => { if (s === 'active') { check(); mergeClips(); } });
    const onUrl = (url?: string | null) => { if (url && url.includes('dictate')) toggle(); };
    Linking.getInitialURL().then(onUrl);
    const sub3 = Linking.addEventListener('url', (e) => onUrl(e.url));
    return () => { sub1.remove(); sub2.remove(); sub3.remove(); };
  }, [toggle]);

  // Mirror background dictation on screen when SayIt is open (same mic, same engine).
  useEffect(() => {
    let wave: ReturnType<typeof setInterval> | null = null;
    const sub = Engine.addListener('onBackground', ({ phase: p, text }) => {
      if (p === 'listening') {
        bgRef.current = true;
        go('recording');
        const t0 = Date.now();
        setLevels(Array(BARS).fill(0));
        if (wave) clearInterval(wave);
        wave = setInterval(() => { setElapsed(Date.now() - t0); setLevels((prev) => [...prev.slice(1), Engine.level()]); }, 50);
        return;
      }
      if (wave) { clearInterval(wave); wave = null; }
      if (p === 'working') { go('transcribing'); return; }
      bgRef.current = false;
      if (p === 'copied') { setLastText(text); go('copied'); mergeClips(); }
      else if (p === 'empty') { setMessage("Didn't catch that — try again."); go('error'); }
      else { setMessage(text || 'Something went wrong.'); go('error'); }
    });
    if (Engine.isBackgroundRecording()) { bgRef.current = true; go('recording'); }
    return () => { sub.remove(); if (wave) clearInterval(wave); };
  }, []);

  const setAuto = (v: boolean) => {
    setAutoStop(v); autoStopRef.current = v; Engine.setAutoStop(v);
    AsyncStorage.setItem('autoStop', v ? '1' : '0').catch(() => {});
  };

  const hint =
    phase === 'recording' ? (autoStop ? 'Stops when you pause · or tap' : 'Tap to stop')
    : phase === 'copied' ? 'Copied — paste it in any app'
    : ' ';

  return (
    <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <View style={s.header}>
        <Text style={s.brand}>SayIt</Text>
        <View style={{ flex: 1 }} />
        <View style={s.chip}><Text style={s.chipText}>Parakeet · on-device</Text></View>
        <Pressable onPress={() => setShowSettings(true)} style={s.iconBtn} hitSlop={8}>
          <Text style={s.iconBtnText}>⋯</Text>
        </Pressable>
      </View>

      <View style={s.stage}>
        <Status phase={phase} message={message} elapsed={elapsed} lastText={lastText} />
        <Waveform levels={levels} active={phase === 'recording'} />
      </View>

      <MicButton phase={phase} onPress={toggle} />
      <Text style={s.hint}>{hint}</Text>

      <FlatList
        style={s.list}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12, gap: 8 }}
        data={history}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => copy(item.text)}
            onLongPress={() => saveHistory(history.filter((c) => c.id !== item.id))}
            style={({ pressed }) => [s.clip, pressed && { opacity: 0.6 }]}
          >
            <Text style={s.clipText} numberOfLines={2}>{item.text}</Text>
            <Text style={s.clipIcon}>⧉</Text>
          </Pressable>
        )}
        ListEmptyComponent={<Text style={s.empty}>Your recent dictations show up here. Tap one to copy it again.</Text>}
      />

      <Settings visible={showSettings} onClose={() => setShowSettings(false)} autoStop={autoStop} setAutoStop={setAuto} language={language} setLanguage={setLanguage} />
    </SafeAreaView>
  );
}

function Status({ phase, message, elapsed, lastText }: { phase: Phase; message: string; elapsed: number; lastText: string }) {
  if (phase === 'recording') {
    const sec = Math.floor(elapsed / 1000);
    return <Text style={s.timer}>{`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}.${Math.floor((elapsed % 1000) / 100)}`}</Text>;
  }
  if (phase === 'copied') {
    return (
      <View style={{ alignItems: 'center', gap: 14, paddingHorizontal: 28 }}>
        <Text style={s.copied}>✓  Copied</Text>
        <Text style={s.result} numberOfLines={6} selectable>{lastText}</Text>
      </View>
    );
  }
  if (phase === 'loading' || phase === 'transcribing') {
    return <Text style={s.muted}>{phase === 'loading' ? message : 'Turning speech into text…'}</Text>;
  }
  if (phase === 'error') return <Text style={[s.muted, { color: C.rec }]}>{message}</Text>;
  return <Text style={s.idle}>Tap and talk</Text>;
}

function Waveform({ levels, active }: { levels: number[]; active: boolean }) {
  return (
    <View style={s.wave}>
      {levels.map((l, i) => (
        <View key={i} style={[s.bar, { height: Math.max(4, l * 56), backgroundColor: active ? C.rec : 'rgba(255,255,255,0.12)' }]} />
      ))}
    </View>
  );
}

function MicButton({ phase, onPress }: { phase: Phase; onPress: () => void }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const recording = phase === 'recording';
  useEffect(() => {
    if (!recording) { pulse.stopAnimation(); pulse.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [recording]);
  const color = recording ? C.rec : C.accent;
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] });
  const busy = phase === 'transcribing';
  return (
    <Pressable onPress={onPress} disabled={busy} style={s.micWrap}>
      <Animated.View style={[s.halo, { backgroundColor: color, transform: [{ scale }] }]} />
      <View style={[s.mic, { backgroundColor: color, opacity: busy ? 0.5 : 1 }]}>
        {recording ? <View style={s.stopSq} /> : <MicGlyph />}
      </View>
    </Pressable>
  );
}

function MicGlyph() {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: 22, height: 34, borderRadius: 11, backgroundColor: C.bg }} />
      <View style={{ width: 34, height: 18, marginTop: -10, borderBottomLeftRadius: 18, borderBottomRightRadius: 18, borderWidth: 4, borderTopWidth: 0, borderColor: C.bg }} />
      <View style={{ width: 4, height: 8, backgroundColor: C.bg }} />
    </View>
  );
}

const LANGS: [string, string, string][] = [
  ['en', 'English', 'Parakeet · fastest, best for English'],
  ['ta', 'Tamil', 'Whisper · Tamil, written in Tamil script'],
  ['auto', 'Auto-detect', 'Whisper · picks the language for each clip'],
];

function Settings({ visible, onClose, autoStop, setAutoStop, language, setLanguage }: {
  visible: boolean; onClose: () => void; autoStop: boolean; setAutoStop: (v: boolean) => void;
  language: string; setLanguage: (l: string) => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={s.sheet} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={s.sheetHead}>
          <Text style={s.sheetTitle}>Settings</Text>
          <Pressable onPress={onClose} hitSlop={10}><Text style={s.done}>Done</Text></Pressable>
        </View>

        <View style={s.group}>
          <View style={s.row}>
            <Text style={s.rowText}>Stop automatically when I pause</Text>
            <Switch value={autoStop} onValueChange={setAutoStop} trackColor={{ true: C.accent }} />
          </View>
        </View>

        <Text style={s.groupLabel}>LANGUAGE</Text>
        <View style={s.group}>
          {LANGS.map(([id, name, sub], i) => (
            <Pressable key={id} onPress={() => setLanguage(id)}
              style={[s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line }]}>
              <View style={{ flex: 1 }}>
                <Text style={s.rowText}>{name}</Text>
                <Text style={s.stepText}>{sub}</Text>
              </View>
              {language === id && <Text style={{ color: C.accent, fontSize: 18, fontWeight: '600' }}>✓</Text>}
            </Pressable>
          ))}
        </View>
        <Text style={[s.foot, { marginTop: 8, marginBottom: 4 }]}>Tamil and Auto use Whisper (about 630 MB, downloaded once).</Text>

        <Text style={s.groupLabel}>TRIGGER FROM ANYWHERE</Text>
        <View style={s.group}>
          {[
            ['Back Tap', 'Shortcuts app › + › add “Dictate with SayIt” › Done. Then Settings › Accessibility › Touch › Back Tap › Double Tap › Shortcuts › pick it'],
            ['Action Button', 'Settings › Action Button › Shortcut › Dictate with SayIt'],
            ['Siri', '“Dictate with SayIt”'],
            ['How it works', 'Runs without opening SayIt. A red pill shows in the Dynamic Island while it listens; pause or tap Stop, and the text is copied.'],
          ].map(([t, d], i) => (
            <View key={t} style={[s.step, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line }]}>
              <Text style={s.rowText}>{t}</Text>
              <Text style={s.stepText}>{d}</Text>
            </View>
          ))}
        </View>

        <Text style={s.foot}>Everything runs on your iPhone (NVIDIA Parakeet for English, OpenAI Whisper for Tamil). No internet after the first download, no API, no cost.</Text>
        <Text style={[s.foot, { marginTop: 8 }]}>Version 1.{release.n}</Text>
      </ScrollView>
    </Modal>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, gap: 8 },
  brand: { color: C.text, fontSize: 22, fontWeight: '600', letterSpacing: -0.3 },
  chip: { backgroundColor: C.card, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99 },
  chipText: { color: C.dim, fontSize: 12, fontWeight: '500' },
  iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  iconBtnText: { color: C.text, fontSize: 20, marginTop: -4 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 22 },
  timer: { color: C.text, fontSize: 56, fontWeight: '200', fontVariant: ['tabular-nums'] },
  idle: { color: C.dim, fontSize: 28, fontWeight: '300' },
  muted: { color: C.dim, fontSize: 15, textAlign: 'center', paddingHorizontal: 32, lineHeight: 21 },
  copied: { color: C.accent, fontSize: 15, fontWeight: '600' },
  result: { color: C.text, fontSize: 20, lineHeight: 28, textAlign: 'center' },
  wave: { flexDirection: 'row', alignItems: 'center', height: 60, gap: 3 },
  bar: { width: 4, borderRadius: 2 },
  micWrap: { alignSelf: 'center', width: 150, height: 150, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: 150, height: 150, borderRadius: 75, opacity: 0.18 },
  mic: { width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center' },
  stopSq: { width: 30, height: 30, borderRadius: 7, backgroundColor: C.bg },
  hint: { color: C.dim, fontSize: 13, textAlign: 'center', marginTop: 10, marginBottom: 14, minHeight: 18 },
  list: { maxHeight: 230, flexGrow: 0 },
  clip: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: C.card, borderRadius: 14, padding: 14 },
  clipText: { flex: 1, color: 'rgba(244,244,246,0.85)', fontSize: 15, lineHeight: 20 },
  clipIcon: { color: C.dim, fontSize: 16 },
  empty: { color: C.dim, fontSize: 13, textAlign: 'center', paddingHorizontal: 32, paddingVertical: 8 },
  sheet: { flex: 1, backgroundColor: '#111114', padding: 20 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22 },
  sheetTitle: { color: C.text, fontSize: 22, fontWeight: '600' },
  done: { color: C.accent, fontSize: 17, fontWeight: '600' },
  group: { backgroundColor: C.card, borderRadius: 14, overflow: 'hidden' },
  groupLabel: { color: C.dim, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, marginTop: 26, marginBottom: 8, marginLeft: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14 },
  rowText: { color: C.text, fontSize: 16 },
  step: { padding: 14, gap: 4 },
  stepText: { color: C.dim, fontSize: 13, lineHeight: 18 },
  foot: { color: C.dim, fontSize: 13, lineHeight: 18, marginTop: 22, marginHorizontal: 4 },
});
