// In a chat, only if you switched it on: three replies to choose from. Nothing is sent; the one you pick goes into the text box.
import { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { isGroup, memberName, Room, roomName, S } from '@/lib/matrix';
import { useTheme } from '@/lib/theme';
import { call, errText, useAssist } from './store';
import { Chip } from './bits';

export function Suggest({ room, onPick }: { room: Room; onPick: (text: string) => void }) {
  const { data } = useAssist(); const t = useTheme(); const [list, setList] = useState<string[]>([]), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const texts = room.events.filter(e => e.type === 'm.room.message' && !e.redacted && (e.content?.msgtype === 'm.text') && e.content.body), last = texts[texts.length - 1];
  useEffect(() => { setList([]); setErr(''); }, [last?.event_id]);
  if (!data?.settings.sees.chats || !last || last.sender === S.userId) return null;
  const go = async () => {
    setBusy(true); setErr('');
    try { const r = await call<{ replies: string[] }>('/reply', { name: roomName(room), lines: texts.slice(-12).map(e => ({ me: e.sender === S.userId, who: isGroup(room) ? memberName(room, e.sender) : undefined, text: String(e.content.body).slice(0, 600) })) }); setList(r.replies); }
    catch (e) { setErr(errText(e)); } setBusy(false);
  };
  return (
    <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 10, paddingTop: 10, alignItems: 'center' }}>
      {!list.length && <Chip label={busy ? 'Thinking…' : err || 'Suggest a reply'} onPress={() => { if (!busy) go(); }} />}
      {list.map(x => <Pressable key={x} onPress={() => { onPick(x); setList([]); }} accessibilityRole="button" style={{ maxWidth: 280, backgroundColor: t.fill, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 }}><Text numberOfLines={3} style={{ color: t.ink, fontSize: 15, lineHeight: 20 }}>{x}</Text></Pressable>)}
      {!!list.length && <View><Chip label="Hide" onPress={() => setList([])} /></View>}
    </ScrollView>
  );
}
