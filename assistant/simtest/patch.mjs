// Test copy only (never released): signs in to the pretend server and walks through the screens by itself.
import fs from 'node:fs'; const r=(f,a,b)=>{const s=fs.readFileSync(f,'utf8'); if(!s.includes(a)) throw new Error(f+': '+a); fs.writeFileSync(f,s.replace(a,b))};
r('src/lib/matrix.ts',"S.token = await getItem('inbox.token'); S.userId = await getItem('inbox.user');","S.server = 'http://localhost:9101'; S.token = 't'; S.userId = '@vijay:x';");
r('src/app/_layout.tsx',"startPush(); startCalls(); startConns();","startConns(); walk();");
r('src/assist/Today.tsx',"const look = useCallback(","(globalThis as any).__open = setOpen; const look = useCallback(");
fs.appendFileSync('src/app/_layout.tsx',`
import { setHomeTab, setAsking, finish, getData } from '@/assist/store'; import { askCalendar } from '@/assist/calendar'; import { startPlaces, placesOn } from '@/assist/places'; import { openDetail, openChat, backToList } from '@/lib/layout';
const say = (m: string) => fetch('http://localhost:9101/assistant/api/walk', { method: 'POST', body: m }).catch(() => {});
const poke2 = () => { const t = getData()?.tasks.find(x => x.id === 'd'); if (t) finish(t); };
async function walk() {
  const w = (s: number) => new Promise(f => setTimeout(f, s * 1000)); const G: any = globalThis; const old = G.ErrorUtils?.getGlobalHandler?.(); G.ErrorUtils?.setGlobalHandler?.((e: any, f: boolean) => { say('JSERROR ' + e?.message); old?.(e, f); });
  await w(5); say('SHOT today'); await w(11); poke2(); await w(2); say('SHOT undo'); await w(8); setHomeTab('chats'); await w(2); say('SHOT chats'); await w(11); setHomeTab('feed'); await w(3); say('SHOT feed'); await w(11); setHomeTab('life'); await w(2); say('SHOT life'); await w(11);
  setAsking(true); await w(3); say('SHOT ask'); await w(11); setAsking(false); await w(2); openDetail('/assistant'); await w(3); say('SHOT settings'); await w(11); openDetail('/accounts'); await w(3); say('SHOT accounts'); await w(11); openChat('!r1:x'); await w(3); say('SHOT chat'); await w(11); backToList(); setHomeTab('today'); await w(2); (globalThis as any).__open?.('c'); await w(3); say('SHOT task'); await w(11); (globalThis as any).__open?.(null); await w(2);
  try { say('calendar ' + await askCalendar()); } catch (e: any) { say('CALERROR ' + e?.message); } try { say('places ' + await startPlaces() + ' ' + await placesOn()); } catch (e: any) { say('LOCERROR ' + e?.message); } await w(2); say('SHOT today2'); await w(11); say('END');
}
`);
