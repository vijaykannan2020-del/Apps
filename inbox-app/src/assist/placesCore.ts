// Works out your places and habits from phone locations. Runs only on the phone; positions never leave it.
// What leaves: lines such as "leave:home:wk 2026-12-16 490" (left home at 8:10), once you have named a place.
export type Stop = { p: string; a: number; l: number };           // place id, arrived, left
export type Place = { id: string; lat: number; lng: number; n: number; night: number; day: number; name?: string; hide?: boolean; near?: string; spot?: string; auto?: boolean; asked?: number };
export type PlaceData = { cur: { lat: number; lng: number; n: number; since: number; last: number } | null; places: Place[]; stops: Stop[]; sent: number };
/** What to call a place from what Apple says is there: the shop or building if it has a name of its own, and the street address. */
export function label(a: { name?: string | null; street?: string | null; streetNumber?: string | null; city?: string | null } | undefined) {
  const road = [a?.streetNumber, a?.street].filter(Boolean).join(' '), n = (a?.name || '').trim(), own = n && !/^\d/.test(n) && n !== a?.street && n !== road && n !== a?.city;
  return { near: [road || n, a?.city].filter(Boolean).join(', '), spot: own ? n.slice(0, 40) : '' };
}
/** A place you keep going to gets the name of what is there, by itself. You can change it at any time. */
export function autoName(x: PlaceData) { let n = 0; for (const p of x.places) if (!p.name && !p.hide && p.spot && p.n >= 3 && !x.places.some(o => o.name === p.spot)) { p.name = p.spot; p.auto = true; n++; } if (n) x.sent = 0; return n; }
export const emptyPlaces = (): PlaceData => ({ cur: null, places: [], stops: [], sent: 0 });
const R = 180, MIN_STOP = 8 * 60e3;

export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const k = Math.PI / 180, x = (b.lng - a.lng) * k * Math.cos(((a.lat + b.lat) / 2) * k), y = (b.lat - a.lat) * k;
  return Math.sqrt(x * x + y * y) * 6371000;
}
/** Minutes of [from,to] that fall between two clock hours, in the phone's time zone. */
function inside(from: number, to: number, h1: number, h2: number, weekdays: boolean) {
  let m = 0; const d = new Date(from); d.setHours(0, 0, 0, 0);
  for (let i = 0; i < 40 && +d < to; i++) {
    const s = new Date(d); s.setHours(h1); const e = new Date(d); e.setHours(h2); const w = d.getDay();
    if (!weekdays || (w > 0 && w < 6)) m += Math.max(0, Math.min(to, +e) - Math.max(from, +s)) / 6e4;
    d.setDate(d.getDate() + 1);
  }
  return m;
}
function endStop(x: PlaceData, left: number) {
  const c = x.cur; x.cur = null; if (!c || left - c.since < MIN_STOP) return;
  let p = x.places.filter(q => metres(q, c) < R).sort((a, b) => metres(a, c) - metres(b, c))[0];
  if (!p) { p = { id: Math.round(c.lat * 1e4) + '_' + Math.round(c.lng * 1e4) + '_' + (c.since % 1e6), lat: c.lat, lng: c.lng, n: 0, night: 0, day: 0 }; x.places.push(p); }
  else if (p.n < 20) { p.lat = (p.lat * p.n + c.lat) / (p.n + 1); p.lng = (p.lng * p.n + c.lng) / (p.n + 1); }
  p.n++; p.night += inside(c.since, left, 1, 5, false); p.day += inside(c.since, left, 10, 16, true);
  x.stops.push({ p: p.id, a: c.since, l: left });
  const cut = left - 45 * 864e5; x.stops = x.stops.filter(s => s.l > cut).slice(-600);
  if (x.places.length > 80) { const used = new Set(x.stops.map(s => s.p)); x.places = x.places.filter(q => q.name || used.has(q.id)).sort((a, b) => b.n - a.n).slice(0, 80); }
}
export function addPoint(x: PlaceData, pt: { lat: number; lng: number; at: number; acc?: number | null }) {
  if ((pt.acc ?? 0) > 400 || !Number.isFinite(pt.lat) || !Number.isFinite(pt.lng)) return;
  const c = x.cur; if (c && pt.at <= c.last) return;
  if (c && metres(c, pt) < R) { if (c.n < 30) { c.lat = (c.lat * c.n + pt.lat) / (c.n + 1); c.lng = (c.lng * c.n + pt.lng) / (c.n + 1); c.n++; } c.last = pt.at; return; }
  if (c) endStop(x, pt.at);
  x.cur = { lat: pt.lat, lng: pt.lng, n: 1, since: pt.at, last: pt.at };
}
/** One question at a time: "Is this your home / office / school?" */
export function guess(x: PlaceData): { place: Place; as: 'home' | 'office' | 'school' } | null {
  const free = x.places.filter(p => !p.name && !p.hide), has = (n: string) => x.places.some(p => p.name === n);
  if (!has('home')) { const p = free.filter(q => q.night >= 2 * 180).sort((a, b) => b.night - a.night)[0]; return p ? { place: p, as: 'home' } : null; }
  if (!has('office')) { const p = free.filter(q => q.day >= 3 * 180 && q.n >= 3).sort((a, b) => b.day - a.day)[0]; if (p) return { place: p, as: 'office' }; }
  if (!has('school')) { const p = free.filter(q => schoolish(x, q.id) >= 4).sort((a, b) => b.n - a.n)[0]; if (p) return { place: p, as: 'school' }; }
  return null;
}
/** Weekday stops under 50 minutes, in the morning or the afternoon: on how many days? */
function schoolish(x: PlaceData, id: string) {
  return new Set(x.stops.filter(s => { const d = new Date(s.a), h = d.getHours(); return s.p === id && s.l - s.a < 50 * 6e4 && d.getDay() > 0 && d.getDay() < 6 && ((h >= 7 && h < 10) || (h >= 14 && h < 17)); }).map(s => new Date(s.a).toDateString())).size;
}
const day = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const min = (t: number) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
const part = (t: number) => { const w = new Date(t).getDay(); return w > 0 && w < 6 ? 'wk' : 'we'; };
export const keyOf = (name: string) => ['home', 'office', 'school'].includes(name) ? name : 'place.' + name.normalize('NFKD').replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
/** New lines for the server, only for places with a name. From home only the first leave of the day counts, and only the last arrival. */
export function samples(x: PlaceData, all = false) {
  const out: { key: string; d: string; m: number }[] = [], first = new Set<string>(), name = new Map(x.places.filter(p => p.name).map(p => [p.id, keyOf(p.name!)]));
  for (const s of x.stops) {
    const n = name.get(s.p); if (!n || n === 'place.') continue;
    const k = n + day(s.l); if (!(n === 'home' && first.has(k))) { if (all || s.l > x.sent) out.push({ key: `leave:${n}:${part(s.l)}`, d: day(s.l), m: min(s.l) }); first.add(k); }
    if (n !== 'home' && (all || s.l > x.sent)) out.push({ key: `arrive:${n}:${part(s.a)}`, d: day(s.a), m: min(s.a) });
  }
  return out;
}
