import { Platform, useColorScheme } from 'react-native';
import { useSyncExternalStore } from 'react';
import { subscribe, getVersion, S } from './matrix';

export type Theme = ReturnType<typeof makeTheme>;
// Look of Dec 2026: deep blue night or clear day, one warm coral, Apple's rounded letters. Always use FONT_TITLE with fontWeight '700'.
export const FONT_TITLE = Platform.select({ ios: 'ui-rounded', default: 'SpaceGrotesk_700Bold' }) as string;
function makeTheme(dark: boolean) {
  return {
    dark,
    bg: dark ? '#0C1020' : '#F3F5FB',
    surface: dark ? '#171C30' : '#FFFFFF',
    fill: dark ? '#232A42' : '#E6EAF4', // solid: rows sit on top of their swipe actions
    ink: dark ? '#F2F4FC' : '#131A30',
    soft: dark ? '#A0A8C3' : '#5A6380',
    line: dark ? '#2A314A' : 'rgba(19,26,48,0.10)',
    accent: dark ? '#FF9472' : '#C7431C',
    accentInk: dark ? '#2B0F05' : '#FFFFFF',
    primary: dark ? '#FF9472' : '#131A30',
    primaryText: dark ? '#2B0F05' : '#FFFFFF',
    bubbleIn: dark ? '#171C30' : '#FFFFFF',
    bubbleOut: dark ? '#2B3A66' : '#DCE5FF',
    bubbleOutBorder: dark ? 'rgba(160,180,255,0.25)' : 'rgba(60,90,200,0.18)',
    bubbleOutText: dark ? '#F2F4FC' : '#131A30',
    blue: dark ? '#8AB4FF' : '#2457D6',
    red: dark ? '#FF6F91' : '#C2185B',
    unread: dark ? '#FF9472' : '#C7431C',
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
