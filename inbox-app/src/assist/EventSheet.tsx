// A calendar entry, opened. The calendar itself is never changed from here.
import { useEffect, useState } from 'react';
import { View, Text, Alert, Linking, ActivityIndicator } from 'react-native';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { call, errText, refresh } from './store';
import { hideEvent, Named } from './calendar';
import { Btn, Chip, clockText, dayName, Body } from './bits';
import { alarmFor, setAlarm } from './alarms';
import { joinName } from './join';

export function EventSheet({ ev, onClose }: { ev: Named | null; onClose: () => void }) {
  const t = useTheme(); const [busy, setBusy] = useState(''), [say, setSay] = useState('');
  const [ring, setRing] = useState<number | null>(null), key = ev ? `${ev.phone || ev.id}|${ev.start}` : '';
  useEffect(() => { setSay(''); setBusy(''); setRing(null); if (key) alarmFor(key).then(setRing).catch(() => {}); }, [ev?.id]);
  if (!ev) return <Body onClose={onClose} label="Calendar"><Text style={{ color: t.soft, fontSize: 16 }}>This is no longer in your calendar.</Text></Body>;
  const when = `${dayName(ev.start)}${ev.allDay ? ', all day' : `, ${clockText(ev.start)} to ${clockText(ev.end)}`}`;
  const remind = async (min: number) => { setBusy('r' + min); try { const at = ev.start - min * 6e4; await call('/task/add', { title: ev.own ? 'Work calendar entry' : ev.title, kind: 'event', area: 'other', due: ev.start, place: ev.own ? '' : ev.place, remindAt: at, about: `From your ${ev.cal || 'calendar'}.` }); await refresh(); setSay(`I will remind you ${dayName(at).toLowerCase()} at ${clockText(at)}.`); } catch (e) { Alert.alert('That did not work', errText(e)); } setBusy(''); };
  const ask = async (k: string, q: string) => { setBusy(k); try { const r = await call<{ say: string }>('/ask', { text: `About the calendar entry "${ev.title}" (${when}${ev.place ? ', at ' + ev.place : ''}): ${q}` }); setSay(r.say); } catch (e) { setSay(errText(e)); } setBusy(''); };
  const secret = /^private (appointment|event|meeting)$/i.test(ev.title.trim());
  return (
    <Body onClose={onClose} label={ev.cal || 'Calendar'}>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 26, lineHeight: 32 }}>{ev.title}</Text>
        <Text style={{ color: t.accent, fontSize: 16, fontWeight: '600' }}>{when}</Text>{!!ev.place && <Text style={{ color: t.ink, fontSize: 16, lineHeight: 23 }}>{ev.place}</Text>}
      </View>
      {secret && <Text style={{ color: t.ink, fontSize: 16, lineHeight: 24 }}>This is in your own Outlook calendar, marked Private. Outlook then hides its name, also from me. Open it in Outlook to see what it is.</Text>}
      {!!ev.own && !secret && <Text style={{ color: t.soft, fontSize: 14, lineHeight: 20 }}>From your work calendar. The name stays on this phone; your server only knows that you are busy.</Text>}
      {!!say && <Text selectable style={{ color: t.ink, backgroundColor: t.surface, borderRadius: 18, overflow: 'hidden', padding: 14, fontSize: 16, lineHeight: 24 }}>{say}</Text>}
      {!!busy && !busy.startsWith('r') && <ActivityIndicator color={t.soft} />}
      {!!ev.join && <Btn main icon="videocam-outline" label={`Join in ${joinName(ev.join)}`} onPress={() => Linking.openURL(ev.join!).catch(() => Alert.alert('That did not open', 'Open the meeting from Outlook or Teams.'))} />}
      {!!ev.place && !ev.join && !/teams meeting|online|zoom|virtual/i.test(ev.place) && <Btn main icon="navigate-outline" label="Directions" onPress={() => Linking.openURL('https://maps.apple.com/?daddr=' + encodeURIComponent(ev.place))} />}
      {!ev.allDay && ev.start - 4 * 6e4 > Date.now() && <View style={{ backgroundColor: t.surface, borderRadius: 22, padding: 14, gap: 10 }}>
        <Text style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>{ring === null ? 'Alert me with sound' : `It will sound ${ring} minutes before`}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{[3, 5, 10, 15].filter(m => ev.start - m * 6e4 > Date.now() + 3e4).map(m => <Chip key={m} label={`${m} min`} on={ring === m} onPress={async () => { const to = ring === m ? null : m; try { if (await setAlarm(key, ev.title, ev.start, to, ev.place)) setRing(to); else Alert.alert('Notifications are off', 'Allow them in iPhone Settings, Apps, Inbox, Notifications.', [{ text: 'Not now' }, { text: 'Open Settings', onPress: () => Linking.openSettings() }]); } catch (e) { Alert.alert('That did not work', errText(e)); } }} />)}</View>
        <Text style={{ color: t.soft, fontSize: 13, lineHeight: 18 }}>A notification with sound, set on this phone. It stays quiet if the phone is on silent or in a Focus.</Text>
      </View>}
      {ev.start - 36e5 > Date.now() && <Btn icon="alarm-outline" label="Remind me 1 hour before" busy={busy === 'r60'} onPress={() => remind(60)} />}
      {ev.start - 864e5 > Date.now() && <Btn icon="alarm-outline" label="Remind me the day before" busy={busy === 'r1440'} onPress={() => remind(1440)} />}
      {!ev.own && <Btn icon="sparkles-outline" label="Help me prepare" busy={busy === 'p'} onPress={() => ask('p', 'What should I prepare or know, from my emails, tasks and calendar? Add no task unless it is clearly needed.')} />}
      {!!ev.phone && <Btn icon="calendar-outline" label="Open in Calendar" onPress={() => Linking.openURL('calshow:' + Math.round(ev.start / 1000 - 978307200)).catch(() => {})} />}
      {!!ev.phone && <Btn icon="eye-off-outline" label="Hide this in Inbox" busy={busy === 'h'} onPress={async () => { setBusy('h'); try { await hideEvent(ev.phone!); await refresh(); onClose(); } catch (e) { Alert.alert('That did not work', errText(e)); setBusy(''); } }} />}
    </Body>
  );
}
