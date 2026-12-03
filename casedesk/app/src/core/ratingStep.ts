// When to ask for an App Store rating (pure; see data/rating.ts).
/** Which rating ask is due now: 1 = profile set up and the app opened on a 2nd day, 2 = a month later when it has proven useful. */
export function ratingStep(o: { setupDone: boolean; people: number; docs: number; openDays: number; askedAt?: string; asked2At?: string; today: string }): 0 | 1 | 2 {
  if (!o.askedAt) return o.setupDone && o.people >= 1 && o.openDays >= 2 ? 1 : 0;
  if (o.asked2At) return 0;
  const days = (Date.parse(o.today) - Date.parse(o.askedAt.slice(0, 10))) / 864e5;
  return days >= 30 && o.docs >= 3 && o.openDays >= 4 ? 2 : 0;
}
