// Subtitles on the TV over AirPlay (for the Sideline TV iPhone app).
// With AirPlay the TV loads the video address itself, so it cannot read playlist files that sit
// on the phone. The app therefore posts a small HLS "master" playlist (which points at the
// provider's video and adds a subtitle track) plus the subtitle text here, and gets back a normal
// https address that both the phone and the TV can open.
//   POST /api/subs  { master, vtt }  ->  { url }   (url = <public>/subs/<id>/master.m3u8)
//   GET  /subs/<id>/master.m3u8 | subs.m3u8 | subs.vtt
// The id is long and random; entries are deleted after KEEP_HOURS. No video passes through here.
import crypto from 'node:crypto';
import path from 'node:path';
import { promises as fs } from 'node:fs';

const KEEP_HOURS = 12, MAX_ENTRIES = 40, MAX_BODY = 1500000;
const SUBS_PLAYLIST = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:90000\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXTINF:90000,\nsubs.vtt\n#EXT-X-ENDLIST\n';

export function createSubs({ config, json }) {
  const dir = path.join(config.dataDir, 'subs');
  const file = id => path.join(dir, id + '.json');

  async function sweep() {
    await fs.mkdir(dir, { recursive: true });
    const now = Date.now(), live = [];
    for (const name of await fs.readdir(dir).catch(() => [])) {
      const p = path.join(dir, name), st = await fs.stat(p).catch(() => null);
      if (!st) continue;
      if (now - st.mtimeMs > KEEP_HOURS * 3600000) await fs.unlink(p).catch(() => {});
      else live.push({ p, t: st.mtimeMs });
    }
    live.sort((a, b) => a.t - b.t);
    while (live.length >= MAX_ENTRIES) await fs.unlink(live.shift().p).catch(() => {});
  }

  async function handleApi(req, res, p) {
    if (p !== '/api/subs') return false;
    if (req.method !== 'POST') { json(res, 405, { error: 'Use POST.' }); return true; }
    let raw = '';
    for await (const c of req) { raw += c; if (raw.length > MAX_BODY) { json(res, 413, { error: 'That subtitle is too large.' }); return true; } }
    let b; try { b = JSON.parse(raw || '{}'); } catch { json(res, 400, { error: 'Bad request.' }); return true; }
    const master = String(b.master || ''), vtt = String(b.vtt || '');
    if (!master.startsWith('#EXTM3U') || !master.includes('#EXT-X-STREAM-INF') || !/^\s*WEBVTT/.test(vtt)) { json(res, 400, { error: 'Bad playlist or subtitle.' }); return true; }
    await sweep();
    const id = crypto.randomBytes(24).toString('base64url');
    await fs.writeFile(file(id), JSON.stringify({ master, vtt }), { mode: 0o600 });
    json(res, 200, { url: config.publicURL + '/subs/' + id + '/master.m3u8' });
    return true;
  }

  async function handleMedia(req, res, p) {
    const m = p.match(/^\/subs\/([A-Za-z0-9_-]{20,64})\/(master\.m3u8|subs\.m3u8|subs\.vtt)$/);
    if (!m) return false;
    if (req.method !== 'GET' && req.method !== 'HEAD') { json(res, 405, { error: 'Use GET.' }); return true; }
    let e; try { e = JSON.parse(await fs.readFile(file(m[1]), 'utf8')); } catch { json(res, 404, { error: 'This subtitle link has expired.' }); return true; }
    const text = m[2] === 'master.m3u8' ? e.master : m[2] === 'subs.m3u8' ? SUBS_PLAYLIST : e.vtt;
    const buf = Buffer.from(text, 'utf8');
    res.writeHead(200, {
      'Content-Type': m[2] === 'subs.vtt' ? 'text/vtt; charset=utf-8' : 'application/vnd.apple.mpegurl',
      'Content-Length': buf.length, 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*',
    });
    res.end(req.method === 'HEAD' ? undefined : buf);
    return true;
  }

  return { handleApi, handleMedia };
}
