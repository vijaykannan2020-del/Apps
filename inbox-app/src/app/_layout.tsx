// The app shell, the same way as Immigration Wallet: one Apple navigation stack, with Apple's tab bar as its first page
// (src/assist/Home.tsx). iOS places bars, strips and sheets by itself for every iPhone and every iPhone Duo pose.
import { useEffect, useRef, useState } from 'react';
import { View, ActivityIndicator, Platform } from 'react-native';
import { Stack, ThemeProvider, DarkTheme, DefaultTheme } from 'expo-router';
import { useFonts, SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { restore, S } from '@/lib/matrix';
import { useTheme, useStore } from '@/lib/theme';
import { NO_EDGE } from '@/components/PlainEdges';
import { Banner } from '@/components/Banner';
import { startPush } from '@/lib/push';
import { startCalls } from '@/lib/calls';
import { startConns } from '@/lib/conn';
import { startAssist, stopAssist } from '@/assist/store';
import { stopPlaces } from '@/assist/places'; // iOS can wake the app for a place: the task must exist at start
import { CallPill } from '@/components/CallPill';
import { LoginScreen } from '@/components/LoginScreen';
import { refit, useWide } from '@/lib/layout';

export default function RootLayout() {
  const t = useTheme(); useStore();
  useFonts({ SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold }); // titles; system font until loaded
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { restore().finally(() => { setLoaded(true); if (S.token) { startPush(); startCalls(); startConns(); } }); }, []);
  const signedIn = loaded && !!S.token;
  useEffect(() => { if (signedIn) { startAssist(); return () => { stopAssist(); stopPlaces(); }; } }, [signedIn]);
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.bg }}>
      <SafeAreaProvider>
        <StatusBar style={t.dark ? 'light' : 'dark'} />
        {!loaded ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}><ActivityIndicator /></View>
        ) : !S.token ? (
          <LoginScreen />
        ) : (
          <Shell />
        )}
        {loaded && !!S.token && <Banner />}
        {loaded && !!S.token && <CallPill />}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

// Task, event, history: Apple's own sheet. It stops at two heights, follows the finger and closes when pulled down.
const sheet = { presentation: 'formSheet', sheetAllowedDetents: [0.62, 1] as number[], sheetGrabberVisible: true, sheetExpandsWhenScrolledToEdge: true } as const;
function Shell() {
  const t = useTheme(), wide = useWide(), was = useRef(wide);
  useEffect(() => { if (was.current !== wide) { was.current = wide; refit(wide); } }, [wide]);
  const page = { headerShown: true, headerTransparent: Platform.OS === 'ios', headerLargeTitleEnabled: true, headerLargeTitleShadowVisible: false, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal', headerTintColor: t.ink, headerStyle: Platform.OS === 'ios' ? undefined : { backgroundColor: t.bg } } as const;
  return (
    <ThemeProvider value={{ ...(t.dark ? DarkTheme : DefaultTheme), colors: { ...(t.dark ? DarkTheme : DefaultTheme).colors, background: t.bg, card: t.bg, text: t.ink, primary: t.accent, border: t.line } }}>
      <Stack screenLayout={({ children }) => <SafeAreaProvider>{children}</SafeAreaProvider>} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="chat/[id]" options={{ ...page, headerLargeTitleEnabled: false, title: '', scrollEdgeEffects: NO_EDGE }} />
        <Stack.Screen name="info/[id]" options={{ ...page, headerLargeTitleEnabled: false, title: '' }} />
        <Stack.Screen name="media/[id]" options={{ ...page, headerTransparent: false, headerLargeTitleEnabled: false, title: 'Media', headerStyle: { backgroundColor: t.bg } }} />
        <Stack.Screen name="list/[k]" options={{ ...page, title: '' }} />
        <Stack.Screen name="money" options={{ ...page, title: 'Money' }} />
        <Stack.Screen name="desk" options={{ ...page, title: 'Recordings' }} />
        <Stack.Screen name="recording/[id]" options={{ ...sheet, sheetAllowedDetents: [0.8, 1] }} />
        <Stack.Screen name="accounts" options={{ ...page, title: 'Accounts' }} />
        <Stack.Screen name="assistant" options={{ ...page, title: 'Your assistant' }} />
        <Stack.Screen name="task/[id]" options={sheet} />
        <Stack.Screen name="event/[id]" options={sheet} />
        <Stack.Screen name="story/[id]" options={{ ...sheet, sheetAllowedDetents: [0.8, 1] }} />
        <Stack.Screen name="history" options={{ ...sheet, sheetAllowedDetents: [1] }} />
        <Stack.Screen name="ask" options={{ presentation: 'modal' }} />
        <Stack.Screen name="call" options={{ presentation: 'fullScreenModal', gestureEnabled: false, animation: 'fade' }} />
      </Stack>
    </ThemeProvider>
  );
}
