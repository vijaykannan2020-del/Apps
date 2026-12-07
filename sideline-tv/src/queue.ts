// The list being watched (episodes of a series, or the channels in the current list),
// so the player and the TV view can move to the next / previous one.
import type { LinkOpts } from './portal';

export type QueueKind = 'episode' | 'channel';
export type QueueItem = { cmd: string; name: string; opts: LinkOpts };
let items: QueueItem[] = [];
let index = -1;
let queueKind: QueueKind = 'episode';

export function setQueue(list: QueueItem[], at: number, kind: QueueKind = 'episode') { items = list; index = at; queueKind = kind; }
export function clearQueue() { items = []; index = -1; }
export function kind(): QueueKind { return queueKind; }
export function current(): QueueItem | null { return items[index] || null; }
export function hasNext() { return index >= 0 && index < items.length - 1; }
export function hasPrev() { return index > 0; }
export function next(): QueueItem | null { if (!hasNext()) return null; index++; return items[index]; }
export function prev(): QueueItem | null { if (!hasPrev()) return null; index--; return items[index]; }
