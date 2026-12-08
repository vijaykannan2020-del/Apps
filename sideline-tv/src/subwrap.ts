// Puts an online subtitle onto the TV during AirPlay.
// With AirPlay the TV opens the video address itself, so everything it needs must be on the internet,
// not in files on the phone (that is why the earlier phone-file version showed no subtitles on the TV).
// So: build a small master playlist (provider's video + our subtitle track), post it with the
// subtitle to the Sideline server, and play the https address it returns. Video never passes
// through the server; the TV still pulls it straight from the provider.
import { fetch as xfetch } from 'expo/fetch';
import { MAG_UA } from './portal';
import { buildMaster, firstPts, firstSegment, firstVariant, isMaster, isPlaylist, toVtt } from './subcore';

export const SUBS_SERVER = 'https://vijayinbox.duckdns.org/sideline';
const NOT_HLS = 'This title is sent as one plain video file, so subtitles can\'t be added for AirPlay. Use Screen Mirroring with subtitles on the phone instead.';

// Reads a playlist. Stops early if the address turns out to be a big video file instead.
async function getPlaylist(url: string): Promise<string> {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 15000);
  try {
    let r: any;
    try { r = await xfetch(url, { headers: { 'User-Agent': MAG_UA }, signal: c.signal }); }
    catch (e: any) {
      if (e?.name === 'AbortError' || !/\.m3u8(\?|$)/i.test(url)) throw e;
      const r2 = await fetch(url, { headers: { 'User-Agent': MAG_UA }, signal: c.signal });   // older fetch, only for clear playlist links
      if (!r2.ok) throw new Error('The video server answered ' + r2.status + '.');
      return await r2.text();
    }
    if (!r.ok) throw new Error('The video server answered ' + r.status + '.');
    const type = String(r.headers.get('content-type') || '').toLowerCase();
    if (/video\/(mp4|x-matroska|webm|quicktime|x-msvideo)/.test(type)) { c.abort(); throw new Error(NOT_HLS); }
    const reader = r.body?.getReader?.();
    if (!reader) return await r.text();
    const dec = new TextDecoder(); let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (value) text += dec.decode(value, { stream: true });
      if (text.length >= 7 && !isPlaylist(text)) { c.abort(); throw new Error(NOT_HLS); }
      if (text.length > 3000000) { c.abort(); throw new Error('The video playlist is too large.'); }
      if (done) break;
    }
    return text;
  } finally { clearTimeout(t); }
}

// The video's first timestamp, read from the start of its first piece (0 when it can't be read).
async function startPts(segUrl: string): Promise<number> {
  if (!segUrl) return 0;
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 6000);
  try {
    const r: any = await xfetch(segUrl, { headers: { 'User-Agent': MAG_UA, Range: 'bytes=0-65535' }, signal: c.signal });
    if (!r.ok) return 0;
    const reader = r.body?.getReader?.();
    let bytes: Uint8Array;
    if (reader) {
      const parts: Uint8Array[] = []; let n = 0;
      while (n < 65536) { const { done, value } = await reader.read(); if (value) { parts.push(value); n += value.length; } if (done) break; }
      c.abort();
      bytes = new Uint8Array(n); let o = 0; for (const p of parts) { bytes.set(p, o); o += p.length; }
    } else bytes = new Uint8Array(await r.arrayBuffer());
    return firstPts(bytes) || 0;
  } catch { return 0; } finally { clearTimeout(t); }
}

export async function wrapWithSubtitle(streamUrl: string, subUrl: string, lang = 'en'): Promise<string> {
  // 1. The subtitle file.
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 15000);
  let srt = '';
  try {
    const r = await fetch(subUrl, { signal: c.signal });
    if (!r.ok) throw new Error('Subtitle download failed (' + r.status + ').');
    srt = await r.text();
  } finally { clearTimeout(t); }
  if (!srt.includes('-->')) throw new Error('That subtitle file was empty or in an unsupported format.');

  // 2. The provider's playlist, and where the video clock starts.
  const top = await getPlaylist(streamUrl);
  if (!isPlaylist(top)) throw new Error(NOT_HLS);
  let pts = 0;
  try {
    if (isMaster(top)) { const v = firstVariant(top, streamUrl); if (v) pts = await startPts(firstSegment(await getPlaylist(v), v)); }
    else pts = await startPts(firstSegment(top, streamUrl));
  } catch {}

  // 3. Hand both to the server and get an https address the TV can open.
  const c2 = new AbortController(); const t2 = setTimeout(() => c2.abort(), 15000);
  try {
    const r = await fetch(SUBS_SERVER + '/api/subs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: c2.signal,
      body: JSON.stringify({ master: buildMaster(top, streamUrl, lang), vtt: toVtt(srt, pts) }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j?.url) throw new Error(j?.error || 'The Sideline server did not accept the subtitle (' + r.status + ').');
    return String(j.url);
  } catch (e: any) {
    throw new Error(e?.name === 'AbortError' ? 'The Sideline server did not answer.' : (e?.message || String(e)));
  } finally { clearTimeout(t2); }
}
