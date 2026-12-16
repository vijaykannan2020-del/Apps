// iOS blurs a list where it runs under a bar. Chats are drawn from the bottom up, and then iOS blurs the whole chat instead
// of only its edge. This switches that effect off for the list directly inside.
import { ReactElement } from 'react';
import { Platform, UIManager, View } from 'react-native';
import { ScrollViewMarker } from 'react-native-screens/experimental';

const has = Platform.OS === 'ios' && (() => { try { return UIManager.hasViewManagerConfig('RNSScrollViewMarker'); } catch { return false; } })();
export const NO_EDGE = { top: 'hidden', bottom: 'hidden', left: 'hidden', right: 'hidden' } as const;
export function PlainEdges({ children }: { children: ReactElement }) { return has ? <ScrollViewMarker style={{ flex: 1 }} scrollEdgeEffects={NO_EDGE}>{children}</ScrollViewMarker> : <View style={{ flex: 1 }}>{children}</View>; }
