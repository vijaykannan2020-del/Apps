// Cast to the TV with AirPlay: iPhone's own player hands the video to an Apple TV, an AirPlay TV,
// or a Fire TV running an AirPlay receiver app (e.g. AirScreen). Only the TV then pulls the stream,
// so it counts as one device on your subscription.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useKeepAwake } from 'expo-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '../src/theme';
import { loadSettings } from '../src/store';
import { portalFor, MAG_UA } from '../src/portal';
import * as Q from '../src/queue';
import { lookup } from '../src/tmdb';
import { findSubtitles, type WebSub } from '../src/subs';
import { wrapWithSubtitle } from '../src/subwrap';

export default function Cast() {
  const [tryLive, setTryLive] = useState(false);
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ uri: string; name: string; live?: string; cmd?: string; opts?: string; at?: string }>();
  const { uri, name, live } = params;
  const [src, setSrc] = useState<string | null>(null);  // what the player loads (plain video, or subtitle-wrapped)
  const [plain, setPlain] = useState('');               // the plain video link (no subtitles)
  const [curName, setCurName] = useState(String(name));
  const [hasNext, setHasNext] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [err, setErr] = useState('');
  const [step, setStep] = useState('Getting a fresh link for the TV…');

  // Subtitles
  const [sheet, setSheet] = useState(false);
  const [subs, setSubs] = useState<WebSub[] | null>(null);
  const [subBusy, setSubBusy] = useState(false);
  const [subMsg, setSubMsg] = useState('');
  const [activeSub, setActiveSub] = useState('');       // url of the subtitle now on the TV
  const wantSub = useRef(false);                        // a subtitle-wrapped stream is loaded: keep its track switched on

  useEffect(() => { setHasNext(Q.hasNext()); }, []);

  const canPlay = (!live || tryLive) && !!src;
  const player = useVideoPlayer(canPlay ? { uri: String(src), contentType: 'hls', headers: { 'User-Agent': MAG_UA } } : null, p => {
    p.allowsExternalPlayback = true;
    p.staysActiveInBackground = true;
    p.showNowPlayingNotification = true;
    const at = Number(params.at || 0);
    if (at > 5) p.currentTime = at;
    p.play();
  });

  // First load: a fresh link just for the TV (provider links are often single-use).
  useEffect(() => {
    (async () => {
      try {
        const p = portalFor(await loadSettings());
        const opts = (() => { try { return JSON.parse(String(params.opts || '{}')); } catch { return {}; } })();
        const fresh = params.cmd !== undefined && !live ? await p.link(String(params.cmd), 'movie', opts) : String(uri);
        setPlain(fresh); setSrc(fresh); setStep('');
      } catch (e: any) { setPlain(String(uri)); setSrc(String(uri)); setStep(''); }
    })();
  }, []);

  useEffect(() => {
    if (!player) return;
    const sub = player.addListener('statusChange', ({ status, error }) => {
      if (status !== 'error') return;
      // If a subtitle-wrapped stream fails, fall back to plain video so playback doesn't die.
      if (activeSub && plain) { wantSub.current = false; setActiveSub(''); setErr('That subtitle stopped the video, so it was turned off.'); player.replaceAsync({ uri: plain, contentType: 'hls', headers: { 'User-Agent': MAG_UA } }).then(() => player.play()).catch(() => {}); return; }
      setErr(error?.message || 'This video cannot be cast this way.');
    });
    const pick = (tracks: any[]) => { if (wantSub.current && tracks && tracks.length) { try { player.subtitleTrack = tracks[0]; } catch {} } };
    const loaded = player.addListener('sourceLoad', e => pick(e.availableSubtitleTracks));
    const tracks = player.addListener('availableSubtitleTracksChange', e => pick(e.availableSubtitleTracks));
    const end = player.addListener('playToEnd', () => { if (!live && Q.hasNext()) nextEpisode(); });
    return () => { sub.remove(); end.remove(); loaded.remove(); tracks.remove(); };
  }, [player, activeSub, plain]);

  async function nextEpisode() {
    const n = Q.next();
    if (!n) { setHasNext(false); return; }
    setSwitching(true); setErr('');
    try {
      const p = portalFor(await loadSettings());
      const link = await p.link(String(n.cmd), live ? 'live' : 'movie', n.opts);
      setPlain(link); setActiveSub(''); wantSub.current = false;  // subtitles reset on a new episode
      await player.replaceAsync({ uri: link, contentType: 'hls', headers: { 'User-Agent': MAG_UA } });
      player.currentTime = 0; player.play();
      setCurName(n.name); setHasNext(Q.hasNext());
    } catch (e: any) { setErr('Could not load the next episode. ' + (e?.message || '')); }
    finally { setSwitching(false); }
  }

  async function searchSubs() {
    setSheet(true);
    if (subs !== null) return;
    setSubBusy(true); setSubMsg('');
    try {
      const parts = String(name).split(' · ');
      const show = parts[0];
      const season = Number((String(name).match(/season\s*(\d+)/i) || [])[1] || 0);
      const ep = Number((parts.slice(2).join(' ').match(/episode\s*(\d+)/i) || [])[1] || 0);
      const isEp = !live && season > 0 && ep > 0;
      const hit = await lookup(show, isEp ? 'tv' : 'movie');
      if (!hit) throw new Error('Could not find this title on TMDB. Add your TMDB key in Settings if you haven\'t.');
      const list = await findSubtitles(hit.id, ['en', 'ta', 'hi'], isEp ? season : undefined, isEp ? ep : undefined);
      setSubs(list);
      if (!list.length) setSubMsg('No subtitles found online for ' + hit.title + '.');
    } catch (e: any) { setSubMsg(e.message || String(e)); }
    finally { setSubBusy(false); }
  }

  async function applySub(url: string, lang: string) {
    setSheet(false); setSwitching(true); setErr('');
    const pos = player ? player.currentTime : 0;
    try {
      if (!url) {
        wantSub.current = false;
        await player.replaceAsync({ uri: plain, contentType: 'hls', headers: { 'User-Agent': MAG_UA } });
        setActiveSub('');
      } else {
        const master = await wrapWithSubtitle(plain, url, lang);
        wantSub.current = true;
        await player.replaceAsync({ uri: master, contentType: 'hls', headers: { 'User-Agent': MAG_UA } });
        setActiveSub(url);
        try { const list = player.availableSubtitleTracks; if (list.length) player.subtitleTrack = list[0]; } catch {}
      }
      if (pos > 5) player.currentTime = pos;
      player.play();
    } catch (e: any) {
      setErr('Video is playing without subtitles. ' + (e?.message || ''));
      try { await player.replaceAsync({ uri: plain, contentType: 'hls', headers: { 'User-Agent': MAG_UA } }); if (pos > 5) player.currentTime = pos; player.play(); setActiveSub(''); } catch {}
      wantSub.current = false;
    }
    finally { setSwitching(false); }
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000', paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: 12 }}>
        <Pressable onPress={() => router.back()} hitSlop={14} style={{ backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}>
          <Text style={{ color: '#fff', fontWeight: '600' }}>✕  Close</Text>
        </Pressable>
        <Text numberOfLines={1} style={{ color: '#fff', marginLeft: 12, flex: 1, fontWeight: '600' }}>{curName}</Text>
        {canPlay && !live ? (
          <Pressable onPress={searchSubs} disabled={switching} hitSlop={10} style={{ backgroundColor: activeSub ? C.accent : 'rgba(255,255,255,0.12)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginLeft: 8 }}>
            <Text style={{ color: '#fff', fontWeight: '600' }}>{activeSub ? 'Subtitles ✓' : 'Subtitles'}</Text>
          </Pressable>
        ) : null}
        {hasNext && canPlay ? (
          <Pressable onPress={nextEpisode} disabled={switching} hitSlop={10} style={{ backgroundColor: C.accent, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, marginLeft: 8, opacity: switching ? 0.6 : 1 }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{switching ? '…' : live ? 'Next ch. ▸▸' : 'Next ▸▸'}</Text>
          </Pressable>
        ) : null}
      </View>

      {canPlay ? (
        <>
          <VideoView player={player} style={{ flex: 1 }} nativeControls allowsPictureInPicture contentFit="contain" />
          <Text style={{ color: '#bbb', textAlign: 'center', padding: 16, paddingBottom: insets.bottom + 16 }}>
            {err ? err + '\n\n' : ''}{switching ? 'Loading…\n\n' : ''}{step ? step + '\n\n' : ''}Tap the video, then the AirPlay icon (▭ with a triangle) and pick your TV.{'\n'}Want subtitles on the TV? Tap Subtitles above and pick one (before or after you connect the TV). Fire TV needs the free "AirScreen" app.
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

      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)} supportedOrientations={['portrait', 'landscape']}>
        <Pressable style={{ flex: 1, backgroundColor: '#0008' }} onPress={() => setSheet(false)} />
        <View style={{ backgroundColor: C.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, paddingBottom: insets.bottom + 18, maxHeight: '60%' }}>
          <Text style={{ color: C.text, fontSize: 18, fontWeight: '800', marginBottom: 10 }}>Subtitles on TV</Text>
          <ScrollView>
            <Pressable onPress={() => applySub('', 'en')} style={{ paddingVertical: 12 }}>
              <Text style={{ color: activeSub === '' ? C.accent : C.text, fontSize: 16 }}>Off</Text>
            </Pressable>
            {subBusy ? <ActivityIndicator color={C.accent} style={{ marginVertical: 16 }} /> : null}
            {subMsg ? <Text style={{ color: C.dim, paddingVertical: 8 }}>{subMsg}</Text> : null}
            {(subs || []).map((s, i) => (
              <Pressable key={s.url} onPress={() => applySub(s.url, s.lang)} style={{ paddingVertical: 12 }}>
                <Text style={{ color: activeSub === s.url ? C.accent : C.text, fontSize: 15 }}>{s.name} #{i + 1}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}
