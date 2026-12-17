// Finds the link to join an online meeting in the text of a calendar entry. Runs on this phone only.
const MEET = /https:\/\/(?:teams\.microsoft\.com\/(?:l\/meetup-join|meet)\/|teams\.live\.com\/meet\/|[\w-]+\.zoom\.us\/[jw]\/|zoom\.us\/[jw]\/|meet\.google\.com\/[a-z]|[\w-]+\.webex\.com\/)[^\s<>"')\]]*/i;
export function joinLink(...texts: (string | null | undefined)[]): string {
  let s = texts.filter(Boolean).join('\n'); if (!s) return '';
  // Outlook wraps links in a "safe link": the real address is inside it
  s = s.replace(/https:\/\/[\w.-]*safelinks\.protection\.outlook\.com\/[^\s<>"')\]]*?[?&]url=([^&\s<>"')\]]+)[^\s<>"')\]]*/gi, (m, u) => { try { return decodeURIComponent(u); } catch { return m; } });
  return (s.match(MEET)?.[0] || '').replace(/[.,;]+$/, '');
}
export const joinName = (u: string) => (/teams\./i.test(u) ? 'Teams' : /zoom/i.test(u) ? 'Zoom' : /google/i.test(u) ? 'Google Meet' : /webex/i.test(u) ? 'Webex' : 'the meeting');
