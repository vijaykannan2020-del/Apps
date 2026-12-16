// A page that opens over the others. It is Apple's own sheet: iOS draws it, moves it with your finger and places it on every
// iPhone and iPhone Duo pose. `Page` is for forms inside a page; a sheet that is a route of its own only needs `Body`.
import { ReactNode, useRef } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SymbolView } from 'expo-symbols';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/lib/theme';
import { Glass } from '@/components/Glass';

export const SPRING = { damping: 26, stiffness: 260, mass: 0.9 };
type Props = { onClose: () => void; label: string; children: ReactNode; keepEnd?: boolean };
export function Body({ onClose, label, children, keepEnd }: Props) {
  const t = useTheme(), ins = useSafeAreaInsets(), sc = useRef<React.ComponentRef<typeof ScrollView>>(null), tall = useRef(0), born = useRef(Date.now());
  return (
    <ScrollView ref={sc} style={{ flex: 1, backgroundColor: t.bg }} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}
      onContentSizeChange={(_, h) => { if (keepEnd && Date.now() - born.current > 1500 && tall.current && h > tall.current + 20) sc.current?.scrollToEnd({ animated: true }); tall.current = h; }}
      contentContainerStyle={{ paddingLeft: 20 + ins.left, paddingRight: 20 + ins.right, paddingTop: 18, paddingBottom: ins.bottom + 24, gap: 16, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Glass interactive style={{ borderRadius: 22 }}><Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>{Platform.OS === 'ios' ? <SymbolView name="xmark" size={17} weight="semibold" tintColor={t.ink} /> : <Ionicons name="close" size={22} color={t.ink} />}</Pressable></Glass>
        <Text numberOfLines={1} style={{ flex: 1, color: t.soft, fontSize: 15 }}>{label}</Text>
      </View>
      {children}
    </ScrollView>
  );
}
export function Page({ visible, ...p }: Props & { visible: boolean }) {
  return <Modal visible={visible} presentationStyle="pageSheet" animationType="slide" allowSwipeDismissal supportedOrientations={['portrait', 'landscape', 'portrait-upside-down']} onRequestClose={p.onClose}><GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider>{visible ? <Body {...p} /> : null}</SafeAreaProvider></GestureHandlerRootView></Modal>;
}
