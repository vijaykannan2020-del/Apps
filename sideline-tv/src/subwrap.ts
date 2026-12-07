// Puts an online subtitle onto the TV during AirPlay.
// iOS only shows subtitles the stream itself carries, so we build a small local HLS "master"
// that points at the provider's video and adds the chosen subtitle as a real WebVTT track.
import * as FS from 'expo-file-system/legacy';
import { fetchVariants } from './hls';
import { MAG_UA } from './portal';

function srtToVtt(raw: string): string {
  const t = raw.replace(/^﻿/, '').replace(/\r/g, '');
  if (/^\s*WEBVTT/.test(t)) {
    // already VTT — make sure it has the timing anchor so it lines up with the video
    return t.includes('X-TIMESTAMP-MAP') ? t : t.replace(/^\s*WEBVTT[^\n]*\n/, 'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:0,LOCAL:00:00:00.000\n');
  }
  const body = t
    .replace(/^\s*\d+\s*$/gm, '')                                   // drop SRT index numbers
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')              // comma -> dot in timestamps
    .trim();
  return 'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:0,LOCAL:00:00:00.000\n\n' + body + '\n';
}

// Returns a local file:// master URL that the cast player can load, or throws.
export async function wrapWithSubtitle(streamUrl: string, subUrl: string, lang = 'en'): Promise<string> {
  // 1. Download the subtitle and convert to WebVTT.
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 15000);
  let srt = '';
  try {
    const r = await fetch(subUrl, { signal: c.signal });
    if (!r.ok) throw new Error('Subtitle download failed (' + r.status + ').');
    srt = await r.text();
  } finally { clearTimeout(t); }
  const vtt = srtToVtt(srt);

  // 2. Pick the actual video media playlist (not a master-of-masters).
  let videoUri = streamUrl;
  try { const v = await fetchVariants(streamUrl, { 'User-Agent': MAG_UA }); if (v.length) videoUri = v[0].url; } catch {}

  // 3. Write the three little playlist files into a fresh folder.
  const dir = (FS.cacheDirectory || '') + 'castsubs-' + Date.now() + '/';
  await FS.makeDirectoryAsync(dir, { intermediates: true });
  await FS.writeAsStringAsync(dir + 'subs.vtt', vtt);
  const DUR = 86400; // long enough to cover any movie/episode
  await FS.writeAsStringAsync(dir + 'subs.m3u8',
    '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:' + DUR + '\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:' + DUR + ',\nsubs.vtt\n#EXT-X-ENDLIST\n');
  await FS.writeAsStringAsync(dir + 'master.m3u8',
    '#EXTM3U\n#EXT-X-VERSION:3\n' +
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="' + lang.toUpperCase() + '",DEFAULT=YES,AUTOSELECT=YES,FORCED=NO,LANGUAGE="' + lang + '",URI="subs.m3u8"\n' +
    '#EXT-X-STREAM-INF:BANDWIDTH=4000000,SUBTITLES="subs"\n' + videoUri + '\n');
  return dir + 'master.m3u8';
}
