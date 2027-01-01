// In-app banner when a message arrives in another chat (works in Expo Go; real push needs the full app).
import { openChat } from '@/lib/layout';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, Text, View, StyleSheet, PanResponder, TextInput, Keyboard } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { S, Banner as B, netOf, sendText, markRead } from '@/lib/matrix';
import { useTheme, useStore } from '@/lib/theme';
import { Avatar } from '@/components/Avatar';

const TAG: Record<string, string> = { whatsapp: '🟢 WhatsApp', instagram: '📸 Instagram', messenger: '🔵 Messenger' };

// Pull the banner down (or press and hold it) to reply right there, like a WhatsApp notification.
export function Banner() {
  const v = useStore(); const t = useTheme(); const ins = useSafeAreaInsets(); const path = usePathname();
  const [cur, setCur] = useState<B | null>(null);
  const y = useRef(new Animated.Value(-160)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [replying, setReplying] = useState(false); const [text, setText] = useState(''); const [sent, setSent] = useState(0);
  const replyingRef = useRef(false);
  const startReply = () => { if (timer.current) clearTimeout(timer.current); replyingRef.current = true; setReplying(true); Haptics.selectionAsync().catch(() => {}); };
  const close = () => { replyingRef.current = false; setReplying(false); setText(''); setSent(0); Keyboard.dismiss(); hide(); };
  const hide = () => Animated.timing(y, { toValue: -160, duration: 200, useNativeDriver: true }).start(() => setCur(null));
  useEffect(() => {
    const b = S.banner; if (!b || (cur && b.at === cur.at)) return;
    S.banner = null;
    if (path === '/login') return;
    if (replyingRef.current && cur && b.room !== cur.room) return; // keep the reply box you're typing in
    setCur(b); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    Animated.spring(y, { toValue: 0, useNativeDriver: true, damping: 18, stiffness: 220 }).start();
    if (timer.current) clearTimeout(timer.current);
    if (!replyingRef.current) timer.current = setTimeout(hide, 4000);
  }, [v]);
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6,
    onPanResponderMove: (_, g) => { y.setValue(g.dy < 0 ? g.dy : Math.min(g.dy * 0.3, 24)); },
    onPanResponderRelease: (_, g) => {
      if (g.dy < -30) close();
      else { if (g.dy > 30) startReply(); Animated.spring(y, { toValue: 0, useNativeDriver: true }).start(); }
    },
  })).current;
  if (!cur) return null;
  const r = S.rooms.get(cur.room);
  const net = r ? netOf(r) : null;
  const send = () => {
    const m = text.trim(); if (!m || !r) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    sendText(r, m).catch(() => {}); markRead(r); setText(''); setSent(n => n + 1);
  };
  return (
    <Animated.View {...pan.panHandlers} style={[styles.wrap, { top: ins.top + 6, transform: [{ translateY: y }] }]} pointerEvents="box-none">
      <Pressable onPress={() => { if (replying) return; close(); openChat(cur.room); }} onLongPress={startReply} delayLongPress={300} style={{ borderRadius: 22, overflow: 'hidden', maxWidth: 560, width: '100%' }}>
        <BlurView intensity={t.dark ? 50 : 70} tint={t.dark ? 'dark' : 'light'} style={[styles.card, { borderColor: t.line }]}>
          {r && <Avatar room={r} size={40} />}
          <View style={{ flex: 1, gap: 2 }}>
            <Text numberOfLines={1} style={{ color: t.ink, fontWeight: '700', fontSize: 15 }}>{cur.title}</Text>
            {!!net && <Text style={{ color: t.soft, fontSize: 12, fontWeight: '600' }}>{TAG[net] || net}</Text>}
            <Text numberOfLines={replying ? 6 : 2} style={{ color: t.ink, opacity: 0.8, fontSize: 14 }}>{cur.body}</Text>
            {replying && (
              <View style={{ marginTop: 8, gap: 6 }}>
                {sent > 0 && <Text style={{ color: t.soft, fontSize: 12 }}>{sent > 1 ? `${sent} replies sent ✓` : 'Sent ✓'}</Text>}
                <View style={[styles.reply, { backgroundColor: t.bg, borderColor: t.line }]}>
                  <TextInput value={text} onChangeText={setText} autoFocus placeholder={`Reply to ${(cur.title || '').split(' ')[0]}…`} placeholderTextColor={t.soft}
                    style={{ flex: 1, color: t.ink, fontSize: 16, paddingVertical: 8 }} returnKeyType="send" onSubmitEditing={send} blurOnSubmit={false} />
                  {text.trim()
                    ? <Pressable onPress={send} accessibilityLabel="Send" style={[styles.send, { backgroundColor: t.accent }]}><Ionicons name="arrow-up" size={18} color={t.accentInk} /></Pressable>
                    : <Pressable onPress={close} accessibilityLabel="Close" hitSlop={8}><Ionicons name="close" size={20} color={t.soft} /></Pressable>}
                </View>
              </View>
            )}
          </View>
        </BlurView>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 10, right: 10, alignItems: 'center', zIndex: 100 },
  reply: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingLeft: 12, paddingRight: 6, minHeight: 40 },
  send: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 22 },
});
