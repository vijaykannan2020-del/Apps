// Pure helpers for "subtitles on the TV" (no phone-only imports, so they can be tested on a computer).

// .srt or .vtt text -> WebVTT that HLS players accept. `mpegts` is the video's first timestamp,
// so the subtitle clock lines up with the video clock.
export function toVtt(raw: string, mpegts = 0): string {
  const t = raw.replace(/^﻿/, '').replace(/\r/g, '');
  const head = 'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:' + Math.max(0, Math.floor(mpegts)) + ',LOCAL:00:00:00.000\n\n';
  if (/^\s*WEBVTT/.test(t)) {
    const body = t.replace(/^\s*WEBVTT[^\n]*\n/, '').replace(/^X-TIMESTAMP-MAP[^\n]*\n/m, '').trim();
    return head + body + '\n';
  }
  const body = t.replace(/^\s*\d+\s*$/gm, '').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2').replace(/\n{3,}/g, '\n\n').trim();
  return head + body + '\n';
}

const abs = (u: string, base: string) => { try { return new URL(u, base).toString(); } catch { return u; } };
const lines = (t: string) => t.replace(/\r/g, '').split('\n');

export const isPlaylist = (text: string) => /^﻿?\s*#EXTM3U/.test(text);
export const isMaster = (text: string) => text.includes('#EXT-X-STREAM-INF');

// The first quality option's address in a master playlist.
export function firstVariant(master: string, base: string): string {
  const l = lines(master);
  for (let i = 0; i < l.length; i++) {
    if (!l[i].startsWith('#EXT-X-STREAM-INF')) continue;
    for (let j = i + 1; j < l.length; j++) { const u = l[j].trim(); if (u && !u.startsWith('#')) return abs(u, base); }
  }
  return '';
}

// The first video piece in a media playlist ('' when the pieces are not plain MPEG-TS).
export function firstSegment(media: string, base: string): string {
  if (media.includes('#EXT-X-MAP') || /#EXT-X-KEY:METHOD=(?!NONE)/.test(media)) return '';
  const l = lines(media);
  for (let i = 0; i < l.length; i++) {
    if (!l[i].startsWith('#EXTINF')) continue;
    for (let j = i + 1; j < l.length; j++) { const u = l[j].trim(); if (u && !u.startsWith('#')) return abs(u, base); }
  }
  return '';
}

// Builds the master playlist the TV opens: the provider's video (addresses made absolute) plus our subtitle track.
export function buildMaster(text: string, url: string, lang: string): string {
  const code = (lang || 'en').toLowerCase().replace(/[^a-z-]/g, '') || 'en';
  const track = '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="' + code.toUpperCase() + '",DEFAULT=YES,AUTOSELECT=YES,FORCED=NO,LANGUAGE="' + code + '",URI="subs.m3u8"';
  if (!isMaster(text)) return '#EXTM3U\n#EXT-X-VERSION:3\n' + track + '\n#EXT-X-STREAM-INF:BANDWIDTH=4000000,SUBTITLES="subs"\n' + url + '\n';
  const out: string[] = ['#EXTM3U'];
  let placed = false;
  for (const raw of lines(text)) {
    const l = raw.trim();
    if (!l || l === '#EXTM3U') continue;
    if (/^#EXT-X-MEDIA:.*TYPE=SUBTITLES/.test(l)) continue;                 // the provider's own subtitle tracks are replaced by ours
    if (!placed && (l.startsWith('#EXT-X-MEDIA') || l.startsWith('#EXT-X-STREAM-INF') || l.startsWith('#EXT-X-I-FRAME'))) { out.push(track); placed = true; }
    if (l.startsWith('#EXT-X-STREAM-INF')) { out.push(l.replace(/,?SUBTITLES="[^"]*"/g, '') + ',SUBTITLES="subs"'); continue; }
    if (l.startsWith('#')) { out.push(l.replace(/URI="([^"]+)"/g, (_m, u) => 'URI="' + abs(u, url) + '"')); continue; }
    out.push(abs(l, url));
  }
  return out.join('\n') + '\n';
}

// The first presentation timestamp (90 kHz) in the start of an MPEG-TS video piece, or null.
export function firstPts(b: Uint8Array): number | null {
  let start = -1;
  for (let i = 0; i + 376 < b.length && i < 2000; i++) if (b[i] === 0x47 && b[i + 188] === 0x47 && b[i + 376] === 0x47) { start = i; break; }
  if (start < 0) return null;
  let best: number | null = null, seen = 0;
  for (let p = start; p + 188 <= b.length && seen < 6; p += 188) {
    if (b[p] !== 0x47) break;
    if (!(b[p + 1] & 0x40)) continue;                       // not the start of a frame
    const afc = (b[p + 3] >> 4) & 3;
    if (!(afc & 1)) continue;                               // no payload
    let q = p + 4; if (afc & 2) q += 1 + b[p + 4];
    if (q + 14 > p + 188) continue;
    if (b[q] !== 0 || b[q + 1] !== 0 || b[q + 2] !== 1) continue;      // not audio/video data
    const id = b[q + 3];
    if (!((id >= 0xc0 && id <= 0xef) || id === 0xbd)) continue;
    if (!(b[q + 7] & 0x80)) continue;                       // no timestamp on this frame
    const pts = (b[q + 9] & 0x0e) * 536870912 + (b[q + 10] << 22) + ((b[q + 11] & 0xfe) << 14) + (b[q + 12] << 7) + (b[q + 13] >> 1);
    seen++;
    if (best === null || pts < best) best = pts;
  }
  return best;
}
