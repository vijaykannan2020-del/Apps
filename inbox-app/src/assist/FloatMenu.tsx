// Apple's own floating menu: it grows out of the button you tap, in Liquid Glass on iOS 26 and later.
import { ReactNode } from 'react';
import { Alert, Platform, Pressable, StyleProp, View, ViewStyle } from 'react-native';
import { MenuView } from '@expo/ui/community/menu';

export type Pick = { title: string; icon: string; run: () => void; red?: boolean; on?: boolean };
export function FloatMenu({ title, label, items, children, style }: { title?: string; label: string; items: Pick[]; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  if (Platform.OS !== 'ios') return <Pressable style={style} accessibilityRole="button" accessibilityLabel={label} onPress={() => Alert.alert(title || label, undefined, [...items.map(i => ({ text: i.title, onPress: i.run })), { text: 'Cancel', style: 'cancel' as const }])}>{children}</Pressable>;
  return (
    <MenuView title={title} style={style} onPressAction={e => items[+e.nativeEvent.event]?.run()} actions={items.map((i, n) => ({ id: String(n), title: i.title, image: i.icon as any, state: i.on ? 'on' as const : undefined, attributes: { destructive: i.red } }))}>
      <View accessible accessibilityRole="button" accessibilityLabel={label}>{children}</View>
    </MenuView>
  );
}
