// A calendar entry, opened. The calendar itself is never changed from here.
import { useEffect, useState } from 'react';
import { View, Text, Alert, Linking, ActivityIndicator } from 'react-native';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { call, errText, Ev, refresh } from './store';
import { Btn, clockText, dayName, Body } from './bits';

export function EventSheet({ ev, onClose }: { ev: Ev | null; onClose: () => void }) {
  const t = useTheme(); const [busy, setBusy] = useState(''), [say, setSay] = useState('');
  useEffect(() => { setSay(''); setBusy(''); }, [ev?.id]);
  if (!ev) return <Body onClose={onClose} label="Calendar"><Text style={{ color: t.soft, fontSize: 16 }}>This is no longer in your calendar.</Text></Body>;
  const when = `${dayName(ev.start)}${ev.allDay ? ', all day' : `, ${clockText(ev.start)} to ${clockText(ev.end)}`}`;
  const remind = async (min: number) => { setBusy('r' + min); try { const at = ev.start - min * 6e4; await call('/task/add', { title: ev.title, kind: 'event', area: 'other', due: ev.start, place: ev.place, remindAt: at, about: `From your ${ev.cal || 'calendar'}.` }); await refresh(); setSay(`I will remind you ${dayName(at).toLowerCase()} at ${clockText(at)}.`); } catch (e) { Alert.alert('That did not work', errText(e)); } setBusy(''); };
  const ask = async (k: string, q: string) => { setBusy(k); try { const r = await call<{ say: string }>('/ask', { text: `About the calendar entry "${ev.title}" (${when}${ev.place ? ', at ' + ev.place : ''}): ${q}` }); setSay(r.say); } catch (e) { setSay(errText(e)); } setBusy(''); };
  return (
    <Body onClose={onClose} label={ev.cal || 'Calendar'}>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 26, lineHeight: 32 }}>{ev.title}</Text>
        <Text style={{ color: t.accent, fontSize: 16, fontWeight: '600' }}>{when}</Text>{!!ev.place && <Text style={{ color: t.ink, fontSize: 16, lineHeight: 23 }}>{ev.place}</Text>}
      </View>
      {!!say && <Text selectable style={{ color: t.ink, backgroundColor: t.surface, borderRadius: 18, overflow: 'hidden', padding: 14, fontSize: 16, lineHeight: 24 }}>{say}</Text>}
      {!!busy && !busy.startsWith('r') && <ActivityIndicator color={t.soft} />}
      {!!ev.place && <Btn main icon="navigate-outline" label="Directions" onPress={() => Linking.openURL('https://maps.apple.com/?daddr=' + encodeURIComponent(ev.place))} />}
      {ev.start - 36e5 > Date.now() && <Btn icon="alarm-outline" label="Remind me 1 hour before" busy={busy === 'r60'} onPress={() => remind(60)} />}
      {ev.start - 864e5 > Date.now() && <Btn icon="alarm-outline" label="Remind me the day before" busy={busy === 'r1440'} onPress={() => remind(1440)} />}
      <Btn icon="sparkles-outline" label="Help me prepare" busy={busy === 'p'} onPress={() => ask('p', 'What should I prepare or know, from my emails, tasks and calendar? Add no task unless it is clearly needed.')} />
      <Btn icon="calendar-outline" label="Open in Calendar" onPress={() => Linking.openURL('calshow:' + Math.round(ev.start / 1000 - 978307200)).catch(() => {})} />
    </Body>
  );
}
