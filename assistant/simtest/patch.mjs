// Test copy only (never released): signs in to the pretend server and walks through the screens by itself.
import fs from 'node:fs'; const r=(f,a,b)=>{const s=fs.readFileSync(f,'utf8'); if(!s.includes(a)) throw new Error(f+': '+a); fs.writeFileSync(f,s.replace(a,b))};
r('src/lib/matrix.ts',"S.token = await getItem('inbox.token'); S.userId = await getItem('inbox.user');","S.server = 'http://localhost:9101'; S.token = 't'; S.userId = '@vijay:x';");
r('src/app/_layout.tsx',"startPush(); startCalls(); startConns();","startConns(); walk();");
fs.appendFileSync('src/app/_layout.tsx',`
import { setHomeTab, finish, getData } from '@/assist/store'; import { askCalendar } from '@/assist/calendar'; import { startPlaces } from '@/assist/places'; import { openDetail, openChat, openTask, openAsk, openHistory, backToList } from '@/lib/layout'; import { router as rt } from 'expo-router'; import { Dimensions as Dim } from 'react-native';
const say = (m: string) => fetch('http://localhost:9101/assistant/api/walk', { method: 'POST', body: m }).catch(() => {});
async function walk() {
  const w = (s: number) => new Promise(f => setTimeout(f, s * 1000)); const G: any = globalThis; const old = G.ErrorUtils?.getGlobalHandler?.(); G.ErrorUtils?.setGlobalHandler?.((e: any, f: boolean) => { say('JSERROR ' + e?.message); old?.(e, f); });
  const shot = async (n: string) => { const d = Dim.get('window'); await say('SIZE ' + Math.round(d.width) + 'x' + Math.round(d.height)); await say('SHOT ' + n); await w(22); };
  const round = async (k: string) => {
    setHomeTab('today'); await w(2); await shot(k + 'today'); openTask('c'); await w(3); await shot(k + 'task'); rt.back(); await w(2);
    for (const x of ['chats', 'feed', 'life'] as const) { setHomeTab(x); await w(3); await shot(k + x); }
    openChat('!r1:x'); await w(3); await shot(k + 'chat'); openAsk(); await w(4); await shot(k + 'ask'); rt.back(); await w(2); openDetail('/assistant'); await w(3); await shot(k + 'settings'); openDetail('/accounts'); await w(3); await shot(k + 'accounts'); backToList(); await w(2); openHistory(); await w(3); await shot(k + 'history'); rt.back(); await w(2);
  };
  await w(5); try { say('calendar ' + await askCalendar()); } catch (e: any) { say('CALERROR ' + e?.message); } try { say('places ' + await startPlaces()); } catch (e: any) { say('LOCERROR ' + e?.message); } await w(2);
openTask('c'); await w(3); await shot('task1'); rt.back(); await w(3); openTask('a'); await w(3); await shot('task2'); rt.back(); await w(3); setHomeTab('chats'); await w(2); openChat('!r1:x'); await w(3); await shot('chat1'); openAsk(); await w(3); await shot('ask1'); rt.back(); await w(2); openDetail('/assistant'); await w(3); await shot('settings1'); backToList(); await w(2); const t = getData()?.tasks.find(x => x.id === 'd'); if (t) finish(t); await w(1); await shot('undo'); say('END');
}
`);
