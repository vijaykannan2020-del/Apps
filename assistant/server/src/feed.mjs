// The news feed: public RSS feeds, sorted by topic and by what you open. Claude only reads the few immigration items that may matter for work.
import { XMLParser } from 'fast-xml-parser';
import path from 'node:path';
import { readJSON, writeJSON, hash, clip } from './util.mjs';
import { think } from './claude.mjs';

export const TOPICS = { immigration: 35, cricket: 25, movies: 20, politics: 20, ai: 15, tech: 15 };
export const NAMES = { immigration: 'Immigration', cricket: 'Cricket', movies: 'Movies', politics: 'Tamil Nadu', ai: 'AI', tech: 'Tech' };
/** A topic of your own is read from a public news search feed (for personal use in a feed reader). */
export const searchFeeds = name => [`https://www.bing.com/news/search?q=${encodeURIComponent(name)}&format=rss`, `https://www.bing.com/news/search?q=${encodeURIComponent(name)}&qft=${encodeURIComponent('sortbydate="1"')}&format=rss`];
export const SOURCES = `immigration|USCIS|https://www.uscis.gov/news/rss-feed/59144
immigration|Federal Register|https://www.federalregister.gov/api/v1/documents.rss?conditions%5Bagencies%5D%5B%5D=u-s-citizenship-and-immigration-services
immigration|Labor Department rules|https://www.federalregister.gov/api/v1/documents.rss?conditions%5Bagencies%5D%5B%5D=employment-and-training-administration
immigration|H-1B rules|https://www.federalregister.gov/api/v1/documents.rss?conditions%5Bterm%5D=H-1B
immigration|Murthy Law|https://www.murthy.com/feed/
immigration|Greenberg Traurig|https://www.gtlaw-insidebusinessimmigration.com/feed/
immigration|Wolfsdorf|https://www.wolfsdorf.com/feed/
immigration|Reddy Neumann Brown|https://rnlawgroup.com/feed/
immigration|Cyrus Mehta|https://blog.cyrusmehta.com/feed
immigration|Global Immigration Blog|https://www.globalimmigrationblog.com/feed/
immigration|RedBus2US|https://redbus2us.com/feed/
immigration|American Immigration Council|https://www.americanimmigrationcouncil.org/feed/
immigration|Economic Times|https://economictimes.indiatimes.com/nri/rssfeeds/7771250.cms
immigration|Times of India|https://timesofindia.indiatimes.com/rssfeeds/7098551.cms
immigration|Hindustan Times|https://www.hindustantimes.com/feeds/rss/world-news/us-news/rssfeed.xml
cricket|Cricinfo|https://www.espncricinfo.com/rss/content/story/feeds/6.xml
cricket|Cricinfo|https://www.espncricinfo.com/rss/content/story/feeds/0.xml
cricket|Times of India|https://timesofindia.indiatimes.com/rssfeeds/54829575.cms
cricket|Hindustan Times|https://www.hindustantimes.com/feeds/rss/cricket/rssfeed.xml
cricket|NDTV Sports|https://feeds.feedburner.com/ndtvsports-cricket
cricket|CricTracker|https://www.crictracker.com/feed/
cricket|News18|https://www.news18.com/commonfeeds/v1/eng/rss/cricket.xml
cricket|India Today|https://www.indiatoday.in/rss/1206550
cricket|The Guardian|https://www.theguardian.com/sport/cricket/rss
cricket|Sky Sports|https://www.skysports.com/rss/12123
cricket|Cricket Times|https://www.crickettimes.com/feed/
cricket|Cricket Addictor|https://cricketaddictor.com/feed/
movies|Cinema Express|https://www.cinemaexpress.com/feed
movies|Dinamalar|https://cinema.dinamalar.com/rss.php
movies|Times of India|https://timesofindia.indiatimes.com/rssfeeds/1081479906.cms
movies|Hindustan Times|https://www.hindustantimes.com/feeds/rss/entertainment/tamil-cinema/rssfeed.xml
movies|Filmibeat Tamil|https://www.filmibeat.com/rss/feeds/tamil-fb.xml
movies|Filmibeat|https://www.filmibeat.com/rss/feeds/filmibeat-fb.xml
movies|123telugu|https://www.123telugu.com/feed
movies|Bollywood Hungama|https://www.bollywoodhungama.com/rss/news.xml
movies|NDTV Movies|https://feeds.feedburner.com/ndtvmovies-latest
movies|Koimoi|https://www.koimoi.com/feed/
movies|Variety|https://variety.com/v/film/feed/
movies|Deadline|https://deadline.com/v/film/feed/
politics|New Indian Express|https://www.newindianexpress.com/states/tamil-nadu/rssfeed/
politics|New Indian Express|https://www.newindianexpress.com/cities/chennai/rssfeed/
politics|DT Next|https://www.dtnext.in/feed
politics|Times of India|https://timesofindia.indiatimes.com/rssfeeds/2950623.cms
politics|The News Minute|https://www.thenewsminute.com/feed
politics|Maalaimalar|https://www.maalaimalar.com/feed
politics|Daily Thanthi|https://www.dailythanthi.com/feed
politics|Vikatan|https://www.vikatan.com/feed
politics|Puthiya Thalaimurai|https://www.puthiyathalaimurai.com/feed
politics|Hindu Tamil|https://www.hindutamil.in/feed
politics|Oneindia Tamil|https://tamil.oneindia.com/rss/feeds/oneindia-tamil-fb.xml
politics|Polimer News|https://www.polimernews.com/feed
politics|Nakkheeran|https://www.nakkheeran.in/rss.xml
politics|News18 Tamil|https://tamil.news18.com/commonfeeds/v1/tam/rss/tamil-nadu.xml
politics|ABP Nadu|https://tamil.abplive.com/news/tamil-nadu/feed
politics|News7 Tamil|https://www.news7tamil.live/feed
ai|TechCrunch|https://techcrunch.com/category/artificial-intelligence/feed/
ai|The Verge|https://www.theverge.com/rss/ai-artificial-intelligence/index.xml
ai|Wired|https://www.wired.com/feed/tag/ai/latest/rss
ai|MIT Technology Review|https://www.technologyreview.com/feed/
ai|Google|https://blog.google/technology/ai/rss/
ai|The Decoder|https://the-decoder.com/feed/
tech|TechCrunch|https://techcrunch.com/feed/
tech|The Verge|https://www.theverge.com/rss/index.xml
tech|Ars Technica|https://feeds.arstechnica.com/arstechnica/index
tech|Engadget|https://www.engadget.com/rss.xml
tech|9to5Mac|https://9to5mac.com/feed/
tech|MacRumors|https://www.macrumors.com/macrumors.xml
tech|Gadgets 360|https://feeds.feedburner.com/gadgets360-latest`.split('\n').map(l => l.split('|')); // each one checked by hand: it loads, is fresh and says what it is about
const ent = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…' };
export const plain = s => { let t = String(s ?? ''); for (let i = 0; i < 2; i++) t = t.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? (() => { try { return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)); } catch { return ''; } })() : ent[e] ?? m); return t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); };
const arr = x => (x == null ? [] : Array.isArray(x) ? x : [x]);
const txt = x => (x && typeof x === 'object' ? x['#text'] ?? '' : x ?? '');
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', processEntities: false, parseTagValue: false });

function picture(i) {
  const c = [...arr(i['media:content']), ...arr(i['media:group']?.['media:content']), ...arr(i['media:thumbnail']), ...arr(i.enclosure)].filter(m => m && m['@url'] && !/video|audio/.test(m['@type'] || '') );
  const best = c.sort((a, b) => (+b['@width'] || 0) - (+a['@width'] || 0))[0]?.['@url'] || (txt(i['News:Image']) ? plain(txt(i['News:Image'])) + '&w=800&h=450&c=14' : '') || txt(i.coverImages) || txt(i.image?.url ?? i.image) || (String(txt(i['content:encoded'])) + String(txt(i.description))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').match(/<img[^>]+src=["']([^"']+)/i)?.[1] || '';
  const u = String(best).replace(/&amp;/g, '&').replace(/^http:/, 'https:'); return /^https:\/\/[^\s"'<>]+$/.test(u) ? u : '';
}
export function topicOf(topic, link, title) {
  const s = (link + ' ' + title).toLowerCase(); if (/^(photos?|pics|gallery|video|watch)\s*[:|]|today('s)? headlines|headlines today|தலைப்புச் செய்தி|live streaming: when and where|wordle|horoscope/i.test(title)) return null;
  if (topic === 'immigration' && /^(switzerland|france|canada|australia|malaysia|germany|singapore|china|japan|brazil|ireland|netherlands|spain|italy|portugal|new zealand|uae|united arab emirates|saudi arabia|qatar|hong kong|south korea|korea|thailand|vietnam|indonesia|philippines|mexico|united kingdom|uk|european union|eu|belgium|sweden|norway|denmark|finland|poland|austria|south africa|israel|turkey|t[uü]rkiye)\b[^:]{0,20}:/i.test(title)) return null; // his work is US immigration
  if (topic === 'immigration') return /uscis\.gov|federalregister\.gov|murthy\.com/.test(link) || /visa|immigra|h-?1b|l-1\b|green card|uscis|permanent resident|citizenship|deport|work permit|\bopt\b/.test(s) ? topic : null;
  if (topic === 'tech' || topic === 'ai') { if (/\b(deals?|discount|% off|coupon|black friday|best .{0,30} (to buy|of 20\d\d))\b/i.test(title)) return null; return /\b(a\.?i\.?|openai|chatgpt|anthropic|claude|gemini|copilot|llms?|artificial intelligence|machine learning|deepmind|nvidia)\b/i.test(title) ? 'ai' : topic === 'ai' && /technologyreview\.com/.test(link) ? null : 'tech'; }
  if (topic !== 'politics') return topic;
  if (/\/(cinema|entertainment|movies?)\b/.test(s)) return 'movies';
  if (/\b(ipl|cricket|odi|t20)\b|\/cricket\b|ஐபிஎல்|ஐ\.பி\.எல்|கிரிக்கெட்/.test(s)) return 'cricket';
  if (/\/(sports?|astrology|devotional|health|lifestyle|beauty|world|business|technology|food|spiritual|horoscope|photo|video|live-?wire)\b|ராசிபலன்|ராசி பலன்/.test(s)) return null;
  if (/\/(education|jobs?|career|gold|recipes?|temple|spirituality|trending|viral|cooking|agriculture|automobile|web-?stories|district)\b/.test(s)) return null;
  if (/thenewsminute\.com/.test(link) && !/tamil|chennai|dmk|tvk|stalin|madras|madurai|coimbatore/.test(s)) return null;
  if (/hindutamil\.in|oneindia\.com|vikatan\.com|puthiyathalaimurai|polimernews|nakkheeran|news18\.com|abplive|news7tamil|maalaimalar|dailythanthi/.test(link)) return /dmk|tvk|bjp|congress|pmk|\bntk\b|stalin|vijay|governor|minister|assembly|election|court|\bcm\b|திமுக|அதிமுக|தவெக|பாஜக|காங்கிரஸ்|பாமக|நாதக|சீமான்|ஸ்டாலின்|விஜய்|எடப்பாடி|பழனிசாமி|அண்ணாமலை|முதல்வர்|முதலமைச்சர்|அமைச்சர்|ஆளுநர்|சட்டமன்ற|சட்டசபை|தேர்தல்|நீதிமன்ற|கூட்டணி|அரசியல்|எம்\.?எல்\.?ஏ|எம்\.?பி|அரசு/.test(s) ? 'politics' : null;
  return 'politics';
}
const TAG = { immigration: [['H-1B', /h-?1b/i], ['L-1', /\bl-?1\b/i], ['Visa bulletin', /visa bulletin|priority date|\beb-?[123]\b/i], ['Green card', /green card|i-140|i-485|perm\b/i], ['Fees and wages', /\bfees?\b|prevailing wage|salary/i], ['Students', /\bopt\b|f-?1\b|student/i]],
  cricket: [['IPL', /\bipl\b|auction|ஐபிஎல்|ஐ\.பி\.எல்/i], ['Women’s cricket', /women|wpl/i], ['Team India', /\bindia\b|\bind\b|kohli|rohit|bumrah|gill/i]],
  movies: [['Box office', /box office|crore|வசூல்/i], ['Reviews', /review|விமர்சனம்/i], ['Trailers', /trailer|teaser|டிரைலர்/i], ['OTT', /\bott\b|netflix|prime video|ஓடிடி/i]],
  ai: [['Models', /\bmodels?\b|gpt|claude|gemini|llama/i], ['Agents', /agent/i], ['Chips', /nvidia|chips?\b|gpu/i], ['Rules', /regulat|law\b|lawsuit|court|copyright/i]],
  tech: [['Apple', /apple|iphone|ipad|\bmac\b|ios\b/i], ['Phones', /phone|android|pixel|galaxy/i], ['Apps', /\bapps?\b|whatsapp|instagram/i], ['Startups', /startup|raises|funding/i]],
  politics: [['Courts', /court|\bhc\b|bail|நீதிமன்ற/i], ['Elections', /election|by-?poll|தேர்தல்/i], ['Government', /minister|government|assembly|\bcm\b|முதல்வர்|அமைச்சர்|அரசு|சட்டசபை/i], ['Chennai', /chennai|சென்னை/i]] };
export function parseFeed(xml, topic, source) {
  const d = parser.parse(xml), items = arr(d.rss?.channel?.item ?? d['rdf:RDF']?.item ?? d.feed?.entry), out = [];
  for (const i of items) {
    const title = clip(plain(txt(i.title)), 170); let link = plain(typeof i.link === 'object' && !i.link['#text'] ? arr(i.link)[0]?.['@href'] : txt(i.link)) || plain(txt(i.guid));
    if (/^https?:\/\/www\.bing\.com\/news\/apiclick/.test(link)) { try { link = decodeURIComponent(link.match(/[?&]url=([^&]+)/)?.[1] || ''); } catch { link = ''; } } // the search feed wraps the address of the paper
    if (!title || !/^https?:\/\//.test(link)) continue;
    const t = topicOf(topic, link, title); if (!t) continue;
    const at = Date.parse(txt(i.pubDate) || txt(i.published) || txt(i.updated) || txt(i['dc:date'])); if (Number.isNaN(at)) continue;
    let sum = clip(plain(txt(i.description) || txt(i.summary)), 320); if (sum.toLowerCase() === title.toLowerCase()) sum = '';
    out.push({ id: hash(link), topic: t, source: clip(plain(txt(i['News:Source'])), 30) || source, title, sum, link: link.replace(/^http:/, 'https:'), img: picture(i), at: Math.min(at, Date.now()), tags: (TAG[t] || []).filter(([, re]) => re.test(title)).map(([n]) => n).slice(0, 3) });
  }
  return out;
}
const words = s => new Set(s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(w => w.length > 3));
const same = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / Math.max(1, Math.min(a.size, b.size)); };

export class Feed {
  constructor(store) { this.store = store; this.file = path.join(store.dir, 'feed.json'); const d = readJSON(this.file, { items: [], briefs: {} }); this.items = d.items; this.briefs = d.briefs; this.digests = d.digests || {}; this.health = {}; this.pages = {}; }
  save() { writeJSON(this.file, { items: this.items, briefs: this.briefs, digests: this.digests }); }
  async refresh(fetcher = fetch) {
    if (this.busy) return this.busy;
    this.busy = (async () => {
      const on = this.topics(), own = (this.store.db.settings.feeds || []).map(f => [f.topic, f.name, f.url]), mine = (this.store.db.settings.topics || []).flatMap(t => searchFeeds(t.name).map(u => [t.id, 'News', u])), got = new Map(this.items.map(i => [i.id, i]));
      await Promise.all([...SOURCES, ...own, ...mine].filter(s => on[s[0]]).map(async ([topic, name, url]) => {
        try {
          const r = await fetcher(url, { headers: { 'User-Agent': 'InboxAssistant/1.0 (personal feed reader)', Accept: 'application/rss+xml, application/xml, text/xml' }, signal: AbortSignal.timeout(20e3) });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const list = parseFeed((await r.text()).slice(0, 4e6), topic, name).slice(0, 40); for (const i of list) got.set(i.id, { ...i, at: got.get(i.id)?.at ?? i.at, got: got.get(i.id)?.got ?? Date.now() });
          this.health[url] = { ok: true, n: list.length, at: Date.now() };
        } catch (e) { this.health[url] = { ok: false, error: clip(e.message, 80), at: Date.now() }; }
      }));
      const cut = Date.now() - 7 * 864e5, keep = [];
      for (const i of [...got.values()].filter(i => i.at > cut).sort((a, b) => b.at - a.at)) { // one story told by many papers is shown once
        const w = words(i.title); const twin = keep.find(k => k.topic === i.topic && Math.abs(k.at - i.at) < 36 * 36e5 && same(w, k._w) >= 0.7);
        if (twin) { twin.more = Math.max(twin.more || 0, 0) + 1; if (!twin.img && i.img) twin.img = i.img; continue; }
        i.more = 0; keep.push(Object.assign(i, { _w: w }));
      }
      this.last = Date.now(); this.items = keep.slice(0, 1500).map(({ _w, ...i }) => i); const ids = new Set(this.items.map(i => i.id)); for (const k of Object.keys(this.briefs)) if (!ids.has(k)) delete this.briefs[k]; for (const k of Object.keys(this.digests)) if (!ids.has(k)) delete this.digests[k];
      this.save();
    })().finally(() => { this.busy = null; });
    return this.busy;
  }
  /** What an immigration story means for an immigration compliance manager. At most 5 new stories a run. */
  async brief() {
    const todo = this.items.filter(i => i.topic === 'immigration' && !this.briefs[i.id] && Date.now() - i.at < 3 * 864e5).slice(0, 12); if (!todo.length) return [];
    const r = await think(this.store, { kind: 'write', auto: true, data: JSON.stringify(todo.map((i, n) => ({ n, source: i.source, title: i.title, summary: i.sum }))),
      task: `The reader manages US immigration compliance (H-1B, L-1, LCA, public access files) for a large employer. For each story give {"n":number,"matters":0-3,"means":"one sentence, at most 22 words, on what it changes for that job, only from the text","date":"YYYY-MM-DD effective date or deadline if the text states one, else null","act":"a first step in at most 8 words, or null"}. matters: 3 = a rule, fee, form, deadline or court order that changes filings; 2 = likely soon; 1 = background; 0 = not relevant (crime cases, general advice). Answer {"stories":[...]}.` });
    const big = []; for (const i of todo) this.briefs[i.id] = { matters: 0 };
    for (const s of Array.isArray(r.stories) ? r.stories : []) { const i = todo[s.n]; if (!i) continue; const m = Math.max(0, Math.min(3, s.matters | 0)); this.briefs[i.id] = { matters: m, means: clip(s.means, 200), date: /^\d{4}-\d\d-\d\d$/.test(s.date || '') ? s.date : null, act: clip(s.act, 70) }; if (m === 3) big.push(i); }
    this.save(); return big;
  }
  /** The topics that are switched on, with their share: the built-in ones and your own. */
  topics() { const s = this.store.db.settings, off = new Set(s.off || []), o = {}; for (const [k, w] of Object.entries(TOPICS)) if (!off.has(k)) o[k] = w; for (const t of s.topics || []) if (!off.has(t.id)) o[t.id] = 15; return o; }
  topicList() { const s = this.store.db.settings, off = new Set(s.off || []); return [...Object.keys(TOPICS).map(id => ({ id, name: NAMES[id], on: !off.has(id), own: false })), ...(s.topics || []).map(t => ({ id: t.id, name: t.name, on: !off.has(t.id), own: true }))]; }
  weight(k) { return Math.max(6, (this.topics()[k] ?? 15) + 2.5 * (this.store.db.feed.topics[k] || 0)); }
  mix() { const k = Object.keys(this.topics()), s = k.reduce((a, t) => a + this.weight(t), 0); return Object.fromEntries(k.map(t => [t, Math.round(this.weight(t) / s * 100)])); }
  /** A page of the feed. The order is fixed when you start at the top, so scrolling never repeats or skips a story; each new start puts what you have not seen yet first. */
  list({ topic, skip = 0, n = 20 } = {}) {
    const k = topic || 'all', f = this.store.db.feed, seen = new Set(f.opened), hid = new Set(f.hidden); if (!skip || !this.pages[k]) this.pages[k] = this.order(topic).map(i => i.id);
    const by = new Map(this.items.map(i => [i.id, i])), ids = this.pages[k], out = ids.slice(skip, skip + n).map(id => by.get(id)).filter(i => i && !hid.has(i.id)); f.shown ||= {};
    for (const i of out) f.shown[i.id] = (f.shown[i.id] || 0) + 1; if (Object.keys(f.shown).length > 3000) for (const id of Object.keys(f.shown)) if (!by.has(id)) delete f.shown[id]; this.store.save();
    return { items: out.map(i => ({ ...i, brief: this.briefs[i.id]?.matters ? this.briefs[i.id] : null, opened: seen.has(i.id) })), next: skip + n, end: skip + n >= ids.length, mix: this.mix(), updated: this.last || 0, total: ids.length };
  }
  /** Stories that came in after the given time. */
  fresh(since, topic) { const on = this.topics(); return this.items.filter(i => (i.got || 0) > since && on[i.topic] && (!topic || i.topic === topic)).length; }
  order(topic) {
    const f = this.store.db.feed, hid = new Set(f.hidden), seen = new Set(f.opened), now = Date.now(), shown = f.shown || {}, on = this.topics(), wt = Object.fromEntries(Object.keys(on).map(k => [k, this.weight(k)]));
    const score = i => wt[i.topic] + 4 * Math.max(-3, Math.min(5, i.tags.reduce((a, t) => a + (f.tags[t] || 0), 0))) + 12 * Math.min(3, this.briefs[i.id]?.matters || 0) + (i.img ? 3 : 0) + Math.min(6, 2 * (i.more || 0)) - (now - i.at) / 36e5 * 1.4 - (seen.has(i.id) ? 60 : 0) - Math.min(45, 15 * (shown[i.id] || 0)) - (i.topic === 'immigration' && this.briefs[i.id]?.matters === 0 ? 20 : 0);
    const pool = this.items.filter(i => !hid.has(i.id) && on[i.topic] && (!topic || i.topic === topic)).map(i => ({ i, s: score(i) })).sort((a, b) => b.s - a.s), out = [], used = {}, from = [];
    // each topic gets its share, no topic three times in a row, and no paper twice in a row
    while (pool.length) {
      const l = out.slice(-2); let k = 0, best = -1e9;
      for (let j = 0, top = {}; j < pool.length && j < 250; j++) { const i = pool[j].i; top[i.topic] = (top[i.topic] || 0) + 1; if (top[i.topic] > 4) continue; const v = pool[j].s - (topic ? 0 : 260 / wt[i.topic] * (used[i.topic] || 0)) - (from.slice(-3).includes(i.source) ? 14 : 0) - (!topic && l.length === 2 && l[0].topic === i.topic && l[1].topic === i.topic ? 500 : 0); if (v > best) { best = v; k = j; } }
      const x = pool.splice(k, 1)[0].i; used[x.topic] = (used[x.topic] || 0) + 1; from.push(x.source); out.push(x);
    }
    return out;
  }
  signal(id, act) {
    const i = this.items.find(x => x.id === id), f = this.store.db.feed; if (!i) return;
    const by = { open: 1, read: 2, more: 3, less: -3 }[act]; if (!by) return;
    f.topics[i.topic] = Math.max(-8, Math.min(16, (f.topics[i.topic] || 0) + by * 0.4)); for (const t of i.tags) f.tags[t] = Math.max(-5, Math.min(8, (f.tags[t] || 0) + by * 0.5));
    if (act === 'open') f.opened = [id, ...f.opened.filter(x => x !== id)].slice(0, 400); if (act === 'less') f.hidden = [id, ...f.hidden].slice(0, 400); this.store.save();
  }
  fade() { const f = this.store.db.feed; for (const m of [f.topics, f.tags]) for (const k of Object.keys(m)) { m[k] *= 0.97; if (Math.abs(m[k]) < 0.1) delete m[k]; } this.store.save(); }
}
