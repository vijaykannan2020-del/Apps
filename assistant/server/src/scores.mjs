// Live cricket scores for the top of the feed, from Cricinfo's public live-score feed. Only matches of the big teams and leagues.
import { XMLParser } from 'fast-xml-parser';
import { clip, hash } from './util.mjs';

const URL = 'https://static.cricinfo.com/rss/livescores.xml';
const NATION = /^(india|australia|england|pakistan|south africa|new zealand|sri lanka|west indies|bangladesh|afghanistan|ireland|zimbabwe)( women| a| u19| under-19s?)?$/i;
const LEAGUE = /super kings|mumbai indians|royal challengers|knight riders|sunrisers|capitals|rajasthan royals|punjab kings|super giants|gujarat titans|hurricanes|heat|sixers|thunder|scorchers|renegades|stars|strikers|mi emirates|mi new york|mi cape town|super kings|kings xi/i;
const side = s => { const m = String(s).trim().match(/^(.*?)(?:\s+(\d+(?:\/\d+)?(?:\s*&\s*\d+(?:\/\d+)?)?))?\s*(\*)?$/); return { name: clip(m?.[1] || s, 40), score: m?.[2] || '', bat: !!m?.[3] }; };
export function parseScores(xml) {
  const d = new XMLParser({ ignoreAttributes: true, parseTagValue: false }).parse(xml), items = [].concat(d?.rss?.channel?.item || []), out = [];
  for (const i of items) {
    const title = String(i.title || ''), p = title.split(/\s+v\s+/); if (p.length !== 2) continue; const a = side(p[0]), b = side(p[1]), id = String(i.guid || i.link || '').match(/match\/(\d+)/)?.[1];
    const na = NATION.test(a.name), nb = NATION.test(b.name), india = /^india\b/i.test(a.name) || /^india\b/i.test(b.name), live = !!(a.score || b.score);
    const rank = (india ? 6 : 0) + (na && nb ? 4 : na || nb ? 2 : 0) + (LEAGUE.test(a.name) && LEAGUE.test(b.name) ? 2 : 0); if (!rank) continue; // club cricket stays out
    out.push({ id: id || hash(title), a, b, live, rank: rank + (live ? 1 : 0), link: id ? `https://www.espncricinfo.com/ci/engine/match/${id}.html` : '' });
  }
  return out.sort((x, y) => y.rank - x.rank).slice(0, 8).map(({ rank, ...m }) => m);
}
let kept = { at: 0, list: [] }, busy = null;
/** The scores, at most a minute old. If the feed cannot be read, the last ones that were read (up to 15 minutes). */
export async function scores(fetcher = fetch) {
  if (Date.now() - kept.at < 6e4) return kept; if (busy) return busy;
  busy = (async () => { try { const r = await fetcher(URL, { headers: { 'User-Agent': 'InboxAssistant/1.0 (personal feed reader)' }, signal: AbortSignal.timeout(12e3) }); if (!r.ok) throw new Error('HTTP ' + r.status); kept = { at: Date.now(), list: parseScores((await r.text()).slice(0, 2e6)) }; } catch { if (Date.now() - kept.at > 15 * 6e4) kept = { at: kept.at, list: [] }; } return kept; })().finally(() => { busy = null; });
  return busy;
}
