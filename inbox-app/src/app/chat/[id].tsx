// A chat as a page of its own (phone, closed Duo). The bar is Apple's: back, who it is, call and video. iOS places those
// clear of the clock on every pose. Unfolded, the same chat is the right side of the Chats tab instead (Home.tsx).
import { useEffect } from 'react';
import { Alert, Platform, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { ChatView, ChatWho } from '@/components/ChatView';
import { setChatOnTop, useSides } from '@/lib/layout';
import { S, isPrivateRoom, roomName } from '@/lib/matrix';
import { startCall, callsAvailable } from '@/lib/calls';
import { useStore, useTheme } from '@/lib/theme';

export default function ChatPage() {
  const { id } = useLocalSearchParams<{ id: string }>(); useStore(); const t = useTheme(), side = useSides();
  useEffect(() => { setChatOnTop(id); return () => setChatOnTop(null); }, [id]);
  const r = S.rooms.get(id), canCall = !!r && isPrivateRoom(r) && callsAvailable;
  const call = (video: boolean) => { if (r) startCall(r, video).catch((e: any) => Alert.alert('Can’t call', e.message || '')); };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingLeft: side.left, paddingRight: side.right }}>
      <Stack.Screen options={{ title: r ? roomName(r) : '', headerTitle: () => (r ? <ChatWho r={r} /> : null), headerTitleAlign: 'left',
        ...(Platform.OS === 'ios' && canCall ? { unstable_headerRightItems: () => [
          { type: 'button' as const, label: 'Video call', accessibilityLabel: 'Video call', icon: { type: 'sfSymbol' as const, name: 'video' as const }, onPress: () => call(true) },
          { type: 'button' as const, label: 'Voice call', accessibilityLabel: 'Voice call', icon: { type: 'sfSymbol' as const, name: 'phone' as const }, onPress: () => call(false) }] } : {}) }} />
      <ChatView key={id} id={id} bar={false} />
    </View>
  );
}
