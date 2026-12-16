import { Platform, useColorScheme } from 'react-native';
import { useSyncExternalStore } from 'react';
import { subscribe, getVersion, S } from './matrix';

export type Theme = ReturnType<typeof makeTheme>;
// Look of Dec 2026: clean page, black ink, one warm signal colour. The life is in the movement (src/assist/motion.tsx). Use FONT_TITLE with fontWeight '700'.
export const FONT_TITLE = Platform.select({ ios: 'ui-rounded', default: 'SpaceGrotesk_700Bold' }) as string;
function makeTheme(dark: boolean) {
  return {
    dark,
    bg: dark ? '#0B0C0F' : '#FFFFFF',
    surface: dark ? '#17191E' : '#F4F5F7',
    fill: dark ? '#24272E' : '#E8EAEE', // solid: rows sit on top of their swipe actions
    ink: dark ? '#F5F6F8' : '#0E0F12',
    soft: dark ? '#A1A5AE' : '#62666F',
    line: dark ? '#262930' : 'rgba(14,15,18,0.08)',
    accent: dark ? '#FF7A52' : '#D43D14',
    accentInk: dark ? '#1F0A03' : '#FFFFFF',
    primary: dark ? '#F5F6F8' : '#0E0F12',
    primaryText: dark ? '#0E0F12' : '#FFFFFF',
    bubbleIn: dark ? '#1C1F25' : '#F1F2F4',
    bubbleOut: dark ? '#2A3550' : '#DFE9FF',
    bubbleOutBorder: dark ? 'rgba(160,180,255,0.25)' : 'rgba(60,90,200,0.18)',
    bubbleOutText: dark ? '#F5F6F8' : '#0E0F12',
    blue: dark ? '#8AB4FF' : '#2457D6',
    red: dark ? '#FF6F91' : '#C2185B',
    unread: dark ? '#FF7A52' : '#D43D14',
  };
}
const LIGHT = makeTheme(false), DARK = makeTheme(true);
export function useTheme(): Theme {
  const sys = useColorScheme();
  useSyncExternalStore(subscribe, getVersion, getVersion);
  const mode = S.prefs.theme === 'auto' ? sys : S.prefs.theme;
  return mode === 'dark' ? DARK : LIGHT;
}

// Re-render a screen whenever chats change
export function useStore() { return useSyncExternalStore(subscribe, getVersion, getVersion); }
