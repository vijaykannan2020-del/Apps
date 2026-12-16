// "Tell me anything": type, dictate with the keyboard's microphone, or paste. It answers, makes tasks and writes replies.
import { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, Modal, ScrollView, KeyboardAvoidingView, Platform, Keyboard, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { call, errText, setAsking, Task, useAssist } from './store';
import { AREA, areaColor, Chip, whenText } from './bits';
import { TaskSheet } from './TaskSheet';
import { Dots, Flow, Press, Sun, Words } from './motion';
import { SOFT } from './Grow';
import { useStatusGutter } from '@/lib/layout';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

type Line = { me?: boolean; text: string; made?: string[]; bad?: boolean };
const KEY = 'assist.talk', IDEAS = ['What does my day look like?', 'Remind me to call back at 4', 'Write a reply to this: '];
/** Grows out of the round button in the bar and goes back into it. */
export function AskSheet() { const { asking } = useAssist(); return <Modal visible={asking} transparent animationType="none" statusBarTranslucent supportedOrientations={['portrait', 'landscape', 'portrait-upside-down']} onRequestClose={() => setAsking(false)}><GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider>{asking ? <Ask /> : null}</SafeAreaProvider></GestureHandlerRootView></Modal>; }
function Ask() {
  const { asking, data } = useAssist(), { width: W, height: H } = useWindowDimensions(), gut = useStatusGutter(), p = useSharedValue(0);
  useEffect(() => { p.value = withSpring(1, SOFT); }, [p]);
  const shut = () => { Keyboard.dismiss(); p.value = withTiming(0, { duration: 280 }, ok => { if (ok) scheduleOnRN(setAsking, false); }); };
  const frame = useAnimatedStyle(() => ({ left: interpolate(p.value, [0, 1], [W - 76, 0], 'clamp'), top: interpolate(p.value, [0, 1], [H - 92, 0], 'clamp'), width: interpolate(p.value, [0, 1], [56, W]), height: interpolate(p.value, [0, 1], [56, H]), borderRadius: interpolate(p.value, [0, 0.9, 1], [28, 40, 0], 'clamp'), opacity: interpolate(p.value, [0, 0.1], [0, 1], 'clamp') })), inner = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [0.3, 0.8], [0, 1], 'clamp') }));
  const fresh = useRef(1e9); const t = useTheme(), ins = useSafeAreaInsets();
  const [text, setText] = useState(''), [lines, setLines] = useState<Line[]>([]), [busy, setBusy] = useState(false), [open, setOpen] = useState<string | null>(null);
  const sc = useRef<React.ComponentRef<typeof ScrollView>>(null), box = useRef<React.ComponentRef<typeof TextInput>>(null);
  useEffect(() => { AsyncStorage.getItem(KEY).then(v => { try { const a = JSON.parse(v || '[]'); if (Array.isArray(a)) setLines(a); } catch {} }); }, []);
  useEffect(() => { if (asking) { const h = setTimeout(() => box.current?.focus(), 350); return () => clearTimeout(h); } }, [asking]);
  const keep = (a: Line[]) => { setLines(a); AsyncStorage.setItem(KEY, JSON.stringify(a.slice(-20))).catch(() => {}); };
  const send = async () => {
    const q = text.trim(); if (!q || busy) return; const a = [...lines, { me: true, text: q }]; keep(a); setText(''); setBusy(true);
    try { const r = await call<{ say: string; made: Task[]; done: string[] }>('/ask', { text: q, history: lines.slice(-6) }); Haptics.selectionAsync().catch(() => {}); fresh.current = a.length; keep([...a, { text: r.say || 'Done.', made: r.made.map(m => m.id) }]); }
    catch (e) { keep([...a, { text: errText(e), bad: true }]); setText(q); }
    setBusy(false);
  };
  const paste = async () => { const c = await Clipboard.getStringAsync(); if (c) setText(v => (v ? v + '\n' : '') + c); };
  return (
    <Animated.View style={[{ position: 'absolute', overflow: 'hidden', backgroundColor: t.bg }, frame]}><Animated.View style={[{ width: W, height: H, paddingLeft: ins.left, paddingRight: Math.max(ins.right, gut) }, inner]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: ins.top + 10, paddingBottom: 8 }}>
          <Pressable onPress={shut} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.fill, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={22} color={t.ink} /></Pressable>
          <Text accessibilityRole="header" style={{ flex: 1, color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 26 }}>Tell me anything</Text>
        </View>
        <ScrollView ref={sc} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={{ padding: 18, gap: 12, flexGrow: 1, justifyContent: 'flex-end' }} onContentSizeChange={() => sc.current?.scrollToEnd({ animated: true })}>
          {!lines.length && <View style={{ gap: 10, marginBottom: 'auto', alignItems: 'center' }}>
            <Sun />
            <Text style={{ color: t.ink, fontSize: 17, lineHeight: 25, textAlign: 'center', maxWidth: 320, marginBottom: 10 }}>A thing to remember, a question about your day, an employee’s question to answer, or a note after a call.</Text>
            {IDEAS.map((i, k) => <Flow glass key={i} i={k + 2}><Chip label={i.trim()} onPress={() => { setText(i); box.current?.focus(); }} /></Flow>)}
          </View>}
          {lines.map((l, i) => l.me ? (
            <Flow key={i} style={{ alignSelf: 'flex-end', maxWidth: '86%', backgroundColor: t.bubbleOut, borderRadius: 20, borderTopRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 }}><Text selectable style={{ color: t.bubbleOutText, fontSize: 16, lineHeight: 22 }}>{l.text}</Text></Flow>
          ) : (
            <Flow key={i} style={{ gap: 8 }}>
              <Words live={i >= fresh.current} text={l.text} style={{ color: l.bad ? t.red : t.ink, fontSize: 17, lineHeight: 25 }} />
              {(l.made || []).map(id => data?.tasks.find(x => x.id === id)).filter((x): x is Task => !!x).map(x => (
                <Pressable key={x.id} onPress={() => setOpen(x.id)} accessibilityRole="button" style={{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: t.surface, borderRadius: 18, padding: 14 }}>
                  <Ionicons name={x.kind === 'reply' ? 'create-outline' : AREA[x.area].icon} size={22} color={areaColor(x.area, t.dark)} />
                  <View style={{ flex: 1 }}><Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>{x.title}</Text><Text style={{ color: x.ask ? t.accent : t.soft, fontSize: 14 }}>{x.status === 'done' ? 'Done' : x.ask || (x.kind === 'reply' ? 'Reply ready to check' : whenText(x) || 'Added to Today')}</Text></View>
                  <Ionicons name="chevron-forward" size={18} color={t.soft} />
                </Pressable>
              ))}
            </Flow>
          ))}
          {busy && <Dots label="Thinking" />}
        </ScrollView>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: Math.max(12, ins.bottom) }}>
          <Pressable onPress={paste} accessibilityRole="button" accessibilityLabel="Paste" style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: t.fill, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="clipboard-outline" size={21} color={t.ink} /></Pressable>
          <TextInput ref={box} value={text} onChangeText={setText} multiline placeholder="Type or dictate" placeholderTextColor={t.soft} style={{ flex: 1, color: t.ink, backgroundColor: t.surface, fontSize: 16, lineHeight: 22, borderRadius: 24, paddingHorizontal: 18, paddingTop: 13, paddingBottom: 13, minHeight: 48, maxHeight: 180 }} />
          <Press deep={0.88} onPress={send} disabled={!text.trim() || busy} accessibilityRole="button" accessibilityLabel="Send" style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: text.trim() && !busy ? t.ink : t.fill, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-up" size={22} color={text.trim() && !busy ? t.bg : t.soft} /></Press>
        </View>
        <TaskSheet id={open} onClose={() => setOpen(null)} />
      </KeyboardAvoidingView>
    </Animated.View></Animated.View>
  );
}
