// Runs the real feed reader against the real feeds and prints the first page of the feed.
import { Store } from './server/src/store.mjs'; import { Feed } from './server/src/feed.mjs';
const f = new Feed(new Store('/tmp/probe')); await f.refresh();
for (const [u, h] of Object.entries(f.health)) console.log('SRC', h.ok ? h.n : h.error, u);
console.log('SRC total', f.items.length);
for (const i of f.list({ n: 40 }).items) console.log('ITEM', i.topic, '|', i.source, '|', i.title.slice(0, 90), '|', i.tags.join(','), '|', i.img ? i.img.slice(0, 80) : 'NOIMG', '|', i.more);
