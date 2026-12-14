// Plain helpers (no React Native imports) so they can be tested with Node.

/** Ways the iPhone may spell "Hey Claude" or "Hey VJ" when it hears it. Lower case, no punctuation. */
export const WAKE_WORDS = [
  'hey claude', 'hey claud', 'hey cloud', 'hey clod', 'hey clawed', 'hey clawd', 'hey clyde', 'hey claudia',
  'hey klaud', 'hay claude', 'hey clade', 'hi claude', 'ok claude', 'okay claude',
  // the app's own name works too
  // "Hey VJ" or just "VJ". (Not "Vijay": people saying his name must not wake it.)
  'hey vj', 'hey v j', 'hey veejay', 'hey vee jay', 'hey vg', 'vj', 'v j', 'veejay', 'vee jay',
  // "Hey Sangu" or just "Sangu": the wake name. The iPhone's English speech-to-text has no such word,
  // so these are the spellings it is likely to write for it.
  'hey sangu', 'hey sangoo', 'hey sango', 'hey sungu', 'hey sangho', 'hey san goo', 'hey sang you', 'hey sung you',
  'hey son goo', 'hey sun goo', 'hey sanghu',
  'sangu', 'sangoo', 'sungu', 'sanghu', 'san goo',
];

/** Added under every spoken request so Claude Code answers for the ear, not for a screen. */
export const VOICE_NOTE =
  '(Spoken through smart glasses and typed by speech recognition, so a word may be wrong; go with the likely meaning. ' +
  'The answer will be read aloud: reply in one to three short plain sentences, no lists, no code, no symbols, no links. ' +
  'If you changed files, say what changed in one sentence. If the request is a general question and not about this code, just answer it.)';

/** Added when a glasses photo comes with the request. */
export const EYES_NOTE = '(The attached photo was just taken by the camera in the glasses, so it shows what the user is looking at right now.)';

export type ForgeEvent = { id: string; i?: number; v?: number; kind: string; text?: string; label?: string };

/** True when the request needs a photo from the glasses ("what am I looking at", "read this sign"…). */
export function wantsEyes(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(look(ing)? at|take a look|have a look|can you see|do you see|what do you see|what am i (seeing|holding)|what('s| is) (this|that)\b|what does (this|that|it) say|read (this|that|it)\b|in front of me|in my hand|on (my|the|this) (screen|laptop|monitor|phone|tv)|(this|that) (sign|menu|label|screen|page|error|code|bill|receipt|document|letter|thing|building|plant|car|dish)|take a (photo|picture)|describe (this|that|what))/.test(t);
}

/** Expo wraps native errors in a long sentence; keep only the part worth reading aloud. */
export function nativeReason(message: string): string {
  const parts = String(message || '').split(/Caused by: |→ /);
  return parts[parts.length - 1].trim() || 'The glasses camera did not work.';
}

/** After tapping the circle people still say the wake name out of habit; drop it from the front. */
export function stripWake(text: string): string {
  const t = text.trim();
  const low = t.toLowerCase().replace(/[,.!?;:]/g, ' ').replace(/\s+/g, ' ');
  for (const w of [...WAKE_WORDS].sort((a, b) => b.length - a.length)) {
    if (low === w) return '';
    if (low.startsWith(w + ' ')) {
      // cut the same number of words from the original text
      const n = w.split(' ').length;
      return t.split(/\s+/).slice(n).join(' ').replace(/^[,.!?;:\s]+/, '');
    }
  }
  return t;
}

export function isStopWord(text: string): boolean {
  return /^(stop|cancel|never ?mind|be quiet|quiet|shut up|that's all|thats all)[.!]?$/i.test(text.trim());
}

/** What to read aloud after a turn: Claude's last message, or the error if there was one and no message. */
export function pickReply(events: ForgeEvent[]): string {
  const texts = events.filter(e => e.kind === 'text' && e.text && e.text.trim());
  if (texts.length) return texts[texts.length - 1].text!.trim();
  const err = events.filter(e => e.kind === 'error' && e.text);
  if (err.length) return err[err.length - 1].text!;
  return 'Done.';
}

/** Markdown and code make no sense read aloud; keep the words, cap the length. */
export function cleanForSpeech(text: string, max = 700): string {
  let t = text
    .replace(/```[\s\S]*?```/g, ' (code left out) ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/[*_~>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length > max) {
    const cut = t.slice(0, max);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
    t = (end > max * 0.5 ? cut.slice(0, end + 1) : cut) + ' The rest is in Forge.';
  }
  return t;
}
