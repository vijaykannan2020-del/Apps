// Cast to the TV with AirPlay: iPhone's own player hands the video to an Apple TV, an AirPlay TV,
// or a Fire TV running an AirPlay receiver app (e.g. AirScreen). Only the TV then pulls the stream,
// so it counts as one device on your subscription.
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '../src/theme';
import { loadSettings } from '../src/store';
import { portalFor, MAG_UA } from '../src/portal';
import * as Q from '../src/queue';

export default function Cast() {
  const [tryLive, setTryLive] = useState(false);
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ uri: string; name: string; live?: string; cmd?: string; opts?: string; at?: string }>();
  const { uri, name, live } = params;
  const [src, setSrc] = useState<string | null>(null);
  const [curName, setCurName] = useState(String(name));
  const [hasNext, setHasNext] = useState(false);
  const [switching, setSwitching] = useState(false);
  useEffect(() => { setHasNext(Q.hasNext()); }, []);

  const canPlay = (!live || tryLive) && !!src;
  const player = useVideoPlayer(canPlay ? { uri: String(src), headers: { 'User-Agent': 'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 4 rev: 2721 Safari/533.3' } } : null, p => {
    p.allowsExternalPlayback = true;
    p.staysActiveInBackground = true;        // keep sending to the TV when the app is in the background
    p.showNowPlayingNotification = true;     // lock-screen play/pause while casting
    const at = Number(params.at || 0);
    if (at > 5) p.currentTime = at;
    p.play();
  });
  const [err, setErr] = useState('');
  // A fresh link just for the TV: provider links are often single-use, and the phone's player already used its link.
  const [step, setStep] = useState('Getting a fresh link for the TV…');
  useEffect(() => {
    (async () => {
      try {
        const p = portalFor(await loadSettings());
        const opts = (() => { try { return JSON.parse(String(params.opts || '{}')); } catch { return {}; } })();
        const fresh = params.cmd !== undefined && !live ? await p.link(String(params.cmd), 'movie', opts) : String(uri);
        setSrc(fresh); setStep('');
      } catch (e: any) { setSrc(String(uri)); setStep(''); }
    })();
  }, []);
  useEffect(() => {
    if (!player) return;
    const sub = player.addListener('statusChange', ({ status, error }) => { if (status === 'error') setErr(error?.message || 'This video cannot be cast this way.'); });
    const end = player.addListener('playToEnd', () => { if (!live && Q.hasNext()) nextEpisode(); }); // live never ends
    return () => { sub.remove(); end.remove(); };
  }, [player]);

  // Move to the next episode on the TV without leaving this screen (fresh link each time).
  async function nextEpisode() {
    const n = Q.next();
    if (!n) { setHasNext(false); return; }
    setSwitching(true); setErr('');
    try {
      const p = portalFor(await loadSettings());
      const link = await p.link(String(n.cmd), live ? 'live' : 'movie', n.opts);
      await player.replaceAsync({ uri: link, headers: { 'User-Agent': MAG_UA } });
      player.currentTime = 0;
      player.play();
      setCurName(n.name);
      setHasNext(Q.hasNext());
    } catch (e: any) { setErr('Could not load the next episode. ' + (e?.message || '')); }
    finally { setSwitching(false); }
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: 12 }}>
        <Pressable onPress={() => router.back()} hitSlop={14} style={{ backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}>
          <Text style={{ color: '#fff', fontWeight: '600' }}>✕  Close</Text>
        </Pressable>
        <Text numberOfLines={1} style={{ color: '#fff', marginLeft: 12, flex: 1, fontWeight: '600' }}>{curName}</Text>
        {hasNext && canPlay ? (
          <Pressable onPress={nextEpisode} disabled={switching} hitSlop={10} style={{ backgroundColor: C.accent, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, marginLeft: 10, opacity: switching ? 0.6 : 1 }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{switching ? 'Loading…' : live ? 'Next ch. ▸▸' : 'Next ▸▸'}</Text>
          </Pressable>
        ) : null}
      </View>
      {canPlay ? (
        <>
          <VideoView player={player} style={{ flex: 1 }} nativeControls allowsPictureInPicture contentFit="contain" />
          <Text style={{ color: '#bbb', textAlign: 'center', padding: 16, paddingBottom: insets.bottom + 16 }}>
            {err ? err + '\n\n' : ''}{step ? step + '\n\n' : ''}Tap the video, then the AirPlay icon (▭ with a triangle) and pick your TV.{'\n'}Fire TV: install the free "AirScreen" app on it first.
          </Text>
        </>
      ) : (
        <View style={{ flex: 1, justifyContent: 'center', padding: 28 }}>
          <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700', marginBottom: 12 }}>Casting live TV</Text>
          <Text style={{ color: '#bbb', lineHeight: 21 }}>
            Live channels use a stream format iPhone's AirPlay player can't send. Use Screen Mirroring instead:{'\n\n'}
            1. Go back and play the channel.{'\n'}2. Open Control Center (swipe down from the top-right).{'\n'}3. Tap Screen Mirroring and pick your TV.{'\n\n'}
            Fire TV: install the free "AirScreen" app on it first.
          </Text>
          <Pressable onPress={() => setTryLive(true)} style={{ marginTop: 20, borderColor: '#fff6', borderWidth: 1, padding: 12, borderRadius: 14, alignItems: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '600' }}>Try AirPlay anyway</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
