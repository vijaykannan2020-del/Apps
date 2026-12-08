// Puts an online subtitle onto the TV during AirPlay.
// iOS only shows subtitles the stream itself carries, so we build local HLS playlists:
//   master.m3u8  -> video.m3u8 (local copy of the provider's media playlist, segment URLs made absolute)
//                -> subs.m3u8  -> subs.vtt
// Everything iOS loads is local; only the video segments stay remote. Mixing a local master with a
// remote playlist is what iOS rejects, so we avoid that.
import * as FS from 'expo-file-system/legacy';
import { MAG_UA } from './portal';

async function getText(url: string): Promise<string> {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 15000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': MAG_UA }, signal: c.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally { clearTimeout(t); }
}

function srtToVtt(raw: string): string {
  const t = raw.replace(/^﻿/, '').replace(/\r/g, '');
  if (/^\s*WEBVTT/.test(t)) return t.includes('X-TIMESTAMP-MAP') ? t : t.replace(/^\s*WEBVTT[^\n]*\n/, 'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:0,LOCAL:00:00:00.000\n');
  const body = t.replace(/^\s*\d+\s*$/gm, '').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2').trim();
  return 'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:0,LOCAL:00:00:00.000\n\n' + body + '\n';
}

// Make every segment / key / map URL in a media playlist absolute, so a local copy still works.
function absolutize(text: string, base: string): string {
  return text.replace(/\r/g, '').split('\n').map(line => {
    const l = line.trim();
    if (!l) return line;
    if (l.startsWith('#')) {
      return l.replace(/URI="([^"]+)"/g, (_m, u) => { try { return 'URI="' + new URL(u, base).toString() + '"'; } catch { return _m; } });
    }
    try { return new URL(l, base).toString(); } catch { return line; }
  }).join('\n');
}

export async function wrapWithSubtitle(streamUrl: string, subUrl: string, lang = 'en'): Promise<string> {
  // 1. Subtitle -> WebVTT.
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 15000);
  let srt = '';
  try {
    const r = await fetch(subUrl, { signal: c.signal });
    if (!r.ok) throw new Error('Subtitle download failed (' + r.status + ').');
    srt = await r.text();
  } finally { clearTimeout(t); }
  const vtt = srtToVtt(srt);

  // 2. Resolve to a real media playlist. If the URL is a master, follow its best variant.
  let mediaUrl = streamUrl;
  let streamInf = '';
  let media = await getText(streamUrl);
  if (media.includes('#EXT-X-STREAM-INF')) {
    const lines = media.split('\n');
    let best = { bw: -1, url: '', inf: '' };
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].startsWith('#EXT-X-STREAM-INF')) continue;
      const u = (lines[i + 1] || '').trim();
      if (!u || u.startsWith('#')) continue;
      const bw = Number((lines[i].match(/BANDWIDTH=(\d+)/) || [])[1] || 0);
      if (bw >= best.bw) best = { bw, url: new URL(u, streamUrl).toString(), inf: lines[i] };
    }
    if (best.url) { mediaUrl = best.url; streamInf = best.inf; media = await getText(mediaUrl); }
  }
  if (!media.includes('#EXTINF')) throw new Error('No playable video track found for this title.');

  // 3. Write local playlists (segments stay remote, made absolute).
  const dir = (FS.cacheDirectory || '') + 'castsubs-' + Date.now() + '/';
  await FS.makeDirectoryAsync(dir, { intermediates: true });
  await FS.writeAsStringAsync(dir + 'video.m3u8', absolutize(media, mediaUrl));
  await FS.writeAsStringAsync(dir + 'subs.vtt', vtt);
  const DUR = 90000;
  await FS.writeAsStringAsync(dir + 'subs.m3u8',
    '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:' + DUR + '\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:' + DUR + ',\nsubs.vtt\n#EXT-X-ENDLIST\n');

  // Reuse the variant's own STREAM-INF (codecs/resolution help iOS); add the subtitle group.
  let inf = streamInf ? streamInf.replace(/,?SUBTITLES="[^"]*"/g, '') : '#EXT-X-STREAM-INF:BANDWIDTH=4000000';
  inf += ',SUBTITLES="subs"';
  await FS.writeAsStringAsync(dir + 'master.m3u8',
    '#EXTM3U\n#EXT-X-VERSION:3\n' +
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="' + lang.toUpperCase() + '",DEFAULT=YES,AUTOSELECT=YES,FORCED=NO,LANGUAGE="' + lang + '",URI="subs.m3u8"\n' +
    inf + '\nvideo.m3u8\n');
  return dir + 'master.m3u8';
}
