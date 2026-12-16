const F = `immigration https://www.uscis.gov/news/rss-feed/59144
immigration https://www.federalregister.gov/api/v1/documents.rss?conditions%5Bagencies%5D%5B%5D=u-s-citizenship-and-immigration-services
immigration https://www.murthy.com/feed/
immigration https://www.boundless.com/blog/feed/
immigration https://ogletree.com/practice-areas/immigration/feed/
immigration https://economictimes.indiatimes.com/nri/rssfeeds/7771250.cms
immigration https://www.business-standard.com/rss/immigration-22301.rss
cricket https://www.espncricinfo.com/rss/content/story/feeds/0.xml
cricket https://www.espncricinfo.com/rss/content/story/feeds/6.xml
cricket https://timesofindia.indiatimes.com/rssfeeds/54829575.cms
cricket https://indianexpress.com/section/sports/cricket/feed/
cricket https://www.crictracker.com/feed/
movies https://www.cinemaexpress.com/feed
movies https://timesofindia.indiatimes.com/rssfeeds/1081479906.cms
movies https://indianexpress.com/section/entertainment/tamil/feed/
movies https://tamil.filmibeat.com/rss/feeds/tamil-fb.xml
movies https://cinema.dinamalar.com/rss.php
movies https://www.dailythanthi.com/cinema/feed
politics https://www.dtnext.in/feed
politics https://www.thenewsminute.com/feed
politics https://www.thenewsminute.com/tamil-nadu/feed
politics https://www.vikatan.com/feed
politics https://www.vikatan.com/stories.rss
politics https://www.hindutamil.in/rss/tamilnadu.xml
politics https://www.dinamani.com/feed
politics https://www.maalaimalar.com/feed
politics https://www.dailythanthi.com/feed
politics https://timesofindia.indiatimes.com/rssfeeds/2950623.cms
politics https://indianexpress.com/section/cities/chennai/feed/
politics https://www.newindianexpress.com/states/tamil-nadu/rssfeed/`.split('\n');
for (const l of F) {
  const [t, u] = l.split(' ');
  try {
    const r = await fetch(u, { headers: { 'User-Agent': 'InboxAssistant/1.0 (personal feed reader)', Accept: 'application/rss+xml, application/xml, text/xml' }, signal: AbortSignal.timeout(12000) });
    const x = await r.text(); const it = x.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/g) || [];
    const a = it[0] || '';
    console.log(r.status, t, u, '| items', it.length, '| kb', Math.round(x.length / 1024), '| img', (it.filter(i => /<media:|<enclosure|<img|&lt;img/.test(i)).length), '|', (a.match(/<title>([\s\S]*?)<\/title>/) || [])[1]?.slice(0, 80), '|', (a.match(/<(pubDate|published|updated|dc:date)>([^<]*)/) || [])[2]);
  } catch (e) { console.log('ERR', t, u, e.message, e.cause?.code || ''); }
}
