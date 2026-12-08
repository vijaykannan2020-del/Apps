import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { createSubs } from '../src/subs.mjs';

test('subtitle playlists: post, then the TV can fetch all three files', async () => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'subs-'));
  const json = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  const subs = createSubs({ config: { dataDir, publicURL: 'https://x.test/sideline' }, json });
  const server = http.createServer(async (req, res) => {
    const p = new URL(req.url, 'http://l').pathname;
    if (await subs.handleApi(req, res, p)) return;
    if (await subs.handleMedia(req, res, p)) return;
    json(res, 404, {});
  }).listen(0);
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = b => fetch(base + '/api/subs', { method: 'POST', body: JSON.stringify(b) });
  const master = '#EXTM3U\n#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="EN",URI="subs.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=1,SUBTITLES="subs"\nhttp://p/v.m3u8\n';
  const vtt = 'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:0,LOCAL:00:00:00.000\n\n00:00:01.000 --> 00:00:02.000\nவணக்கம்\n';
  assert.equal((await post({ master: 'nope', vtt })).status, 400);
  assert.equal((await post({ master, vtt: 'x' })).status, 400);
  assert.equal((await post({ master, vtt: 'WEBVTT' + 'x'.repeat(1600000) })).status, 413);
  const r = await post({ master, vtt }); assert.equal(r.status, 200);
  const { url } = await r.json();
  assert.match(url, /^https:\/\/x\.test\/sideline\/subs\/[A-Za-z0-9_-]{32}\/master\.m3u8$/);
  const local = base + new URL(url).pathname.replace('/sideline', '');
  const m = await fetch(local); assert.equal(m.headers.get('content-type'), 'application/vnd.apple.mpegurl'); assert.equal(await m.text(), master);
  assert.match(await (await fetch(local.replace('master.m3u8', 'subs.m3u8'))).text(), /subs\.vtt\n#EXT-X-ENDLIST/);
  const v = await fetch(local.replace('master.m3u8', 'subs.vtt')); assert.match(v.headers.get('content-type'), /text\/vtt/); assert.equal(await v.text(), vtt);
  assert.equal((await fetch(local.replace(/subs\/[^/]+/, 'subs/' + 'a'.repeat(32)))).status, 404);
  assert.equal((await fetch(base + '/subs/../../etc/passwd')).status, 404);
  server.close();
});
