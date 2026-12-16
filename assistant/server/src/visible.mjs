// The text of an email as a person sees it. Many senders add a second, plain copy that mail apps never show, with leftover
// template lines in it ("there is an issue with your account"), so we read the page that is shown and skip its hidden parts.
import { parseDocument } from 'htmlparser2';

const SKIP = new Set(['script', 'style', 'head', 'title', 'template', 'noscript', 'object', 'svg']), BLOCK = /^(p|div|tr|table|li|ul|ol|h[1-6]|br|hr|section|article|header|footer|blockquote|center|pre)$/;
const HIDE = /display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all|(^|[;\s])opacity\s*:\s*0(\.0+)?\s*(;|!|$)|font-size\s*:\s*0(\.0+)?(px|pt|em|%)?\s*(;|!|$)|max-height\s*:\s*0(px)?\s*(;|!|$)/i;
/** Simple ".name { display: none }" rules that hold on every screen (not those inside @media). */
function hiddenNames(html) {
  const out = new Set(); for (const [, css] of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) {
    let depth = 0, flat = '', at = false; for (const part of css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--|-->/g, '').split(/(?<=[{}])/)) { if (!depth && /@/.test(part) && part.endsWith('{')) at = true; if (!at) flat += part; if (part.endsWith('{')) depth++; if (part.endsWith('}') && --depth <= 0) { depth = 0; at = false; } }
    for (const [, names, rule] of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/display\s*:\s*none/i.test(rule)) for (const n of names.split(',')) { const c = /^\s*[a-z]*\.([\w-]+)\s*$/i.exec(n); if (c) out.add(c[1]); }
  } return out;
}
export function visible(html) {
  html = String(html || ''); const names = hiddenNames(html); let out = '';
  const walk = n => {
    if (n.type === 'text') { out += n.data.replace(/\s+/g, ' '); return; } if (n.type === 'comment' || n.type === 'directive') return;
    const a = n.attribs || {}, tag = (n.name || '').toLowerCase(); if (SKIP.has(tag) || 'hidden' in a) return;
    const shown = /display\s*:\s*(block|inline|table)/i.test(a.style || ''); if (HIDE.test(a.style || '') || (!shown && (a.class || '').split(/\s+/).some(c => names.has(c)))) return;
    const block = BLOCK.test(tag); if (block) out += '\n'; for (const c of n.children || []) walk(c);
    if (tag === 'a' && /^https:/.test(a.href || '')) out += ` ${a.href} `; if (tag === 'td' || tag === 'th') out += ' '; if (block) out += '\n';
  };
  walk(parseDocument(html, { decodeEntities: true })); return out.replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
