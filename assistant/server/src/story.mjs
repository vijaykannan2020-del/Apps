// A story as a short card: what happened, in a few lines of our own words, so the page with its ads need not be opened.
// The page is read once, politely, as any reader would. A site that says no is left alone: then only its public feed text is used.
import { parseDocument } from 'htmlparser2';
import { clip, httpErr } from './util.mjs';
import { think } from './claude.mjs';
import { publicUrl } from './ics.mjs';
import { plain } from './feed.mjs';

const OUT = new Set(['script', 'style', 'nav', 'aside', 'footer', 'header', 'form', 'button', 'figure', 'iframe', 'noscript', 'svg', 'template']), AD = /advert|promo|related|newsletter|subscribe|share|social|comment|cookie|taboola|outbrain|sponsor|breadcrumb/i;
const BLOCKED = /(enable javascript|access denied|are you a robot|captcha|checking your browser|automated scraping|request access|unusual traffic|verify you are human|subscribe to (continue|read)|sign in to (continue|read))/i;
/** The words of the article itself: from the page's own data for search engines, else its paragraphs. */
export function article(html) {
  html = String(html || ''); for (const [, j] of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { const all = []; (function go(x) { if (Array.isArray(x)) x.forEach(go); else if (x && typeof x === 'object') { if (typeof x.articleBody === 'string') all.push(x.articleBody); if (x['@graph']) go(x['@graph']); } })(JSON.parse(j.trim())); const b = plain(all.sort((a, c) => c.length - a.length)[0]); if (b.length > 400) return clip(b, 9000); } catch {}
  }
  const text = n => (n.type === 'text' ? n.data : OUT.has(n.name) ? '' : (n.children || []).map(text).join('')), got = { in: [], any: [] };
  const walk = (n, inside) => {
    const tag = (n.name || '').toLowerCase(), a = n.attribs || {}; if (OUT.has(tag) || (tag !== 'body' && tag !== 'html' && tag !== 'article' && AD.test(`${a.class || ''} ${a.id || ''}`))) return;
    const now = inside || tag === 'article' || a.itemprop === 'articleBody'; if (/^(p|li|h2|h3)$/.test(tag)) { const s = text(n).replace(/\s+/g, ' ').trim(); if (s.length > 40) { got.any.push(s); if (now) got.in.push(s); } return; }
    for (const c of n.children || []) walk(c, now);
  };
  walk(parseDocument(html, { decodeEntities: true }), false); const s = got.in.join('\n').length > 300 ? got.in : got.any; return clip([...new Set(s)].join('\n'), 9000);
}
export async function page(link, fetcher = fetch, hops = 0) {
  const u = await publicUrl(link), r = await fetcher(u, { redirect: 'manual', headers: { 'User-Agent': 'InboxAssistant/1.0 (personal reader)', Accept: 'text/html' }, signal: AbortSignal.timeout(12e3) });
  if (r.status >= 300 && r.status < 400 && hops < 4 && r.headers.get('location')) return page(new URL(r.headers.get('location'), u).href, fetcher, hops + 1);
  if (!r.ok || !/html/i.test(r.headers.get('content-type') || 'html')) return ''; return (await r.text()).slice(0, 3e6);
}
/** The Federal Register has an official free service for programs: the rule's own summary and dates. */
async function register(link, fetcher = fetch) {
  const n = /^https:\/\/www\.federalregister\.gov\/documents\/\d{4}\/\d\d\/\d\d\/([\w-]+)\//.exec(link)?.[1]; if (!n) return '';
  const r = await fetcher(`https://www.federalregister.gov/api/v1/documents/${n}.json?${['title', 'action', 'abstract', 'dates', 'effective_on', 'comments_close_on', 'type', 'agency_names'].map(f => 'fields[]=' + f).join('&')}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12e3) }); if (!r.ok) return ''; const j = await r.json();
  return clip([j.type, j.action, (j.agency_names || []).join(', '), j.title, j.abstract, j.dates && 'Dates: ' + j.dates, j.effective_on && 'Effective: ' + j.effective_on, j.comments_close_on && 'Comments close: ' + j.comments_close_on].filter(Boolean).map(x => plain(x)).join('\n'), 9000);
}
export const read = async (link, fetcher) => (/^https:\/\/www\.federalregister\.gov\//.test(link) ? register(link, fetcher) : article(await page(link, fetcher)));
const busy = new Map();
export async function story(store, feed, id, fetcher) {
  const i = feed.items.find(x => x.id === id); if (!i) throw httpErr(404, 'This story is no longer in your feed.'); if (feed.digests[id]) return feed.digests[id]; if (busy.has(id)) return busy.get(id);
  const run = (async () => {
    let body = ''; try { body = await read(i.link, fetcher); } catch {} if (body.length < 300 || BLOCKED.test(body.slice(0, 600))) body = ''; const full = !!body; if (!full && (i.sum || '').length < 60) return { full: false, status: '', points: [], means: '' };
    const r = await think(store, { kind: 'quick', data: `Topic: ${i.topic}\nSource: ${i.source}\nPublished: ${new Date(i.at).toISOString().slice(0, 16)}\nTitle: ${i.title}\nShort version: ${i.sum || 'none'}\n\nText of the page:\n${body || 'could not be read'}`,
      task: `Tell the reader what this news story says, so that they need not open the page. Plain English in your own words, also when the story is in Tamil or Hindi. Never copy a sentence; at most one quote, under 12 words. Only what the text says: no guesses, no outside facts. If the text of the page is not about the title (a notice, a menu, other stories), leave it out and use the title and short version alone. Skip adverts, related links and background everybody knows.
Answer {"status":"the main thing and where it stands now, 1 or 2 short sentences, at most 35 words","points":["${full ? '3 to 5' : '0 to 2'} further facts that matter: numbers, names, dates, what comes next; at most 20 words each; nothing already said in status"],"means":${i.topic === 'immigration' ? '"one sentence on what it changes for someone who manages H-1B and L-1 compliance at a large employer, or null if it changes nothing"' : 'null'}}. If the text is a claim, rumour or opinion, say so. For politics stay neutral and name who says what.` });
    const d = { full, status: clip(r.status, 320), points: (Array.isArray(r.points) ? r.points : []).slice(0, 5).map(x => clip(x, 200)).filter(Boolean), means: clip(r.means, 240) }; if (!d.status) throw httpErr(502, 'No summary came back. Try again.');
    feed.digests[id] = d; feed.save(); return d;
  })().finally(() => busy.delete(id)); busy.set(id, run); return run;
}
