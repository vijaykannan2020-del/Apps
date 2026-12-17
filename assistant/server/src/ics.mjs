// Calendar links (ICS). Work calendars are kept as "busy" only: no titles, no people, no places.
import ical from 'node-ical';
import dns from 'node:dns/promises';
import net from 'node:net';
import { clip, httpErr, hash } from './util.mjs';

const privateIp = ip => net.isIPv6(ip) ? /^(::1?$|f[cd]|fe80|::ffff:(10|127|192\.168|172\.(1[6-9]|2\d|3[01])|169\.254))/i.test(ip) : /^(0|10|127|192\.168|169\.254|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(ip);
/** A web address that is safe to open from this server: https, and not inside the server's own network. */
export async function publicUrl(link) {
  const u = new URL(String(link).trim().replace(/^webcals?:/i, 'https:')); if (u.protocol !== 'https:' || (u.port && u.port !== '443')) throw httpErr(400, 'The link must start with https or webcal.');
  const ips = await dns.lookup(u.hostname, { all: true }).catch(() => { throw httpErr(400, 'That address does not exist.'); }); if (ips.some(x => privateIp(x.address))) throw httpErr(400, 'That address is not allowed.'); return u;
}
export async function getIcs(link, hops = 0) {
  const u = await publicUrl(link);
  const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(20e3) });
  if (r.status >= 300 && r.status < 400 && hops < 4) return getIcs(new URL(r.headers.get('location'), u).href, hops + 1);
  const t = r.ok ? await r.text() : ''; if (!t.includes('BEGIN:VCALENDAR')) throw httpErr(400, 'That link does not open a calendar.'); if (t.length > 8e6) throw httpErr(400, 'That calendar is too large.'); return t;
}
const MEET = /https:\/\/(?:teams\.microsoft\.com\/(?:l\/meetup-join|meet)\/|teams\.live\.com\/meet\/|[\w-]+\.zoom\.us\/[jw]\/|zoom\.us\/[jw]\/|meet\.google\.com\/[a-z]|[\w-]+\.webex\.com\/)[^\s<>"')\]\\]*/i;
/** The link to join an online meeting, from anything the entry says (Outlook and Google each keep it in a field of their own). */
export function joinLink(e) {
  let s = Object.entries(e || {}).filter(([k]) => /teams|conference|url|location|description/i.test(k)).map(([, v]) => (typeof v === 'object' && v ? v.val : v)).filter(v => typeof v === 'string').join('\n'); if (!s) return '';
  s = s.replace(/https:\/\/[\w.-]*safelinks\.protection\.outlook\.com\/[^\s<>"')\]]*?[?&]url=([^&\s<>"')\]]+)[^\s<>"')\]]*/gi, (m, u) => { try { return decodeURIComponent(u); } catch { return m; } });
  return clip((s.match(MEET)?.[0] || '').replace(/[.,;]+$/, ''), 600);
}
export function expand(text, { id, name, busy }, from, to) {
  const out = [], data = ical.sync.parseICS(text), text1 = v => typeof v === 'object' && v ? v.val : v;
  const push = (e, start, end) => { if (+end <= from || +start >= to || e.status === 'CANCELLED' || /^\s*cancell?ed\b/i.test(text1(e.summary) || '') || /^(FREE|TRANSPARENT)$/i.test(e.transparency === 'TRANSPARENT' && busy ? 'FREE' : '')) return; out.push({ id: hash(id + e.uid + +start), start: +start, end: +end, allDay: e.datetype === 'date', title: busy ? 'Busy' : clip(text1(e.summary), 120) || 'Event', place: busy ? '' : clip(text1(e.location), 120), cal: name, busy: !!busy, join: busy ? '' : joinLink(e), src: 'ics:' + id }); };
  for (const e of Object.values(data)) {
    if (e?.type !== 'VEVENT' || !e.start) continue; const len = Math.max(0, (e.end || e.start) - e.start);
    if (!e.rrule) { push(e, e.start, new Date(+e.start + (len || 18e5))); continue; }
    const gone = new Set(Object.values(e.exdate || {}).map(d => +d)), moved = [...new Map(Object.values(e.recurrences || {}).map(m => [+m.recurrenceid || +m.start, m])).values()], hit = new Set(moved.map(m => +m.recurrenceid));
    // a repeat keeps its wall-clock hour when daylight saving changes
    for (const d of e.rrule.between(new Date(from - len - 864e5), new Date(to), true).slice(0, 400)) {
      let s = +d; const tz = e.rrule.origOptions.tzid || e.start.tz; if (tz && e.datetype !== 'date') try { const h = t => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t).split(':'); return +p[0] * 60 + +p[1]; }; let x = h(+e.start) - h(s); if (x > 720) x -= 1440; if (x < -720) x += 1440; if (Math.abs(x) <= 120) s += x * 6e4; } catch {}
      if (gone.has(s) || gone.has(+d) || hit.has(s) || hit.has(+d)) continue; push(e, new Date(s), new Date(s + (len || 18e5)));
    }
    for (const m of moved) push({ ...e, ...m }, m.start, m.end || new Date(+m.start + len));
  }
  return out.sort((a, b) => a.start - b.start).slice(0, 600);
}
export async function refreshIcs(store) {
  const keep = store.db.settings.ics; let changed = false; const links = store.secrets().ics || {};
  for (const c of keep) { try { const ev = expand(await getIcs(links[c.id]), c, Date.now() - 864e5, Date.now() + 21 * 864e5); store.db.events = store.db.events.filter(e => e.src !== 'ics:' + c.id).concat(ev); c.ok = true; c.at = Date.now(); delete c.error; changed = true; } catch (e) { c.ok = false; c.error = clip(e.message, 100); } }
  if (changed) store.db.events = single(store.db.events).sort((a, b) => a.start - b.start); store.save();
}

/** The same calendar added twice, on the phone and as a link, would show every entry twice: the one from the link stays. Two entries are the same when they start and end together and the phone's has the same title or only says Busy. */
export function single(events) {
  const norm = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), link = events.filter(e => String(e.src).startsWith('ics:'));
  const twin = e => link.some(l => (e.allDay && l.allDay ? Math.abs(l.start - e.start) < 864e5 : l.start === e.start && l.end === e.end) && (e.title === 'Busy' ? !e.allDay : false || norm(l.title) === norm(e.title) || (l.title === 'Busy' && !e.allDay)));
  return link.length ? events.filter(e => e.src !== 'phone' || !twin(e)) : events;
}
