import { useEffect, useMemo, useRef, useState, memo } from 'react';
import { View, Text, TextInput, Pressable, FlatList, StyleSheet, Alert, ActivityIndicator, useWindowDimensions } from 'react-native';
import { openChat, openDetail, useLayout, getRootTop } from '@/lib/layout';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import ReanimatedSwipeable, { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { S, Room, MEvent, Net, NETS, visibleRooms, roomName, preview, fmtTime, isUnread, isGroup, isPinned, isArchived, netOf,
  lastMine, setTag, setMarkedUnread, markRead, setMuted, setReminder, dueReminders, searchMessages, bodyPreview, memberName,
  startWhatsAppChat, others , callSummary } from '@/lib/matrix';
import { useTheme, useStore, Theme, FONT_TITLE } from '@/lib/theme';
import { Avatar } from '@/components/Avatar';
import { AppSwitcher, SWITCHER_SPACE } from '@/components/AppSwitcher';
import { ConnDots, ConnBanner } from '@/components/ConnStatus';
import { useStatusGutter, useSides } from '@/lib/layout';
import { Sheet, SheetGroup, SheetItem } from '@/components/Sheet';
import { quickTimes, fmtWhen } from '@/lib/time';

type Tab = 'all' | Net;
type Kind = 'all' | 'unread' | 'groups' | 'starred';
const KINDS: [Kind, string][] = [['all', 'All'], ['unread', 'Unread'], ['groups', 'Groups'], ['starred', '★ Starred']];

function lastIsMissed(r: Room) {
  const ev = r.events[r.events.length - 1];
  return !!ev && ev.type === 'm.call.invite' && callSummary(ev).missed;
}

const Row = memo(function Row({ r, t, open, onMore, selected, fs, compact, edge = 0 }: { edge?: number; r: Room; t: Theme; open: (id: string) => void; onMore: (r: Room) => void; selected: boolean; fs: number; v: number; compact?: boolean }) {
  const sw = useRef<SwipeableMethods>(null);
  const unread = isUnread(r);
  const tick = lastMine(r);
  const draft = S.drafts[r.id];
  const act = (fn: () => void) => () => { Haptics.selectionAsync().catch(() => {}); fn(); sw.current?.close(); };
  return (
    <ReanimatedSwipeable ref={sw} friction={1.6} overshootLeft={false} overshootRight={false}
      renderLeftActions={() => (
        <View style={styles.actions}>
          <Pressable onPress={act(() => (unread ? markRead(r) : setMarkedUnread(r, true)))} style={[styles.act, { backgroundColor: '#0A84FF' }]}>
            <Ionicons name={unread ? 'mail-open' : 'mail-unread'} size={22} color="#fff" /><Text style={styles.actTxt}>{unread ? 'Read' : 'Unread'}</Text></Pressable>
          <Pressable onPress={act(() => setTag(r, 'm.favourite', !isPinned(r)))} style={[styles.act, { backgroundColor: '#FF9F0A' }]}>
            <Ionicons name="pin" size={22} color="#fff" /><Text style={styles.actTxt}>{isPinned(r) ? 'Unpin' : 'Pin'}</Text></Pressable>
        </View>
      )}
      renderRightActions={() => (
        <View style={styles.actions}>
          <Pressable onPress={act(() => onMore(r))} style={[styles.act, { backgroundColor: '#8E8E93' }]}>
            <Ionicons name="ellipsis-horizontal" size={22} color="#fff" /><Text style={styles.actTxt}>More</Text></Pressable>
          <Pressable onPress={act(() => setTag(r, 'm.lowpriority', !isArchived(r)))} style={[styles.act, { backgroundColor: '#5E5CE6' }]}>
            <Ionicons name="archive" size={22} color="#fff" /><Text style={styles.actTxt}>{isArchived(r) ? 'Unarchive' : 'Archive'}</Text></Pressable>
        </View>
      )}>
      <Pressable onPress={() => open(r.id)} onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); onMore(r); }}
        style={({ pressed }) => [styles.row, { backgroundColor: selected || pressed ? t.fill : t.bg }]}>
        <Avatar room={r} size={compact ? 42 : undefined} />
        <View style={[styles.meta, { borderBottomColor: t.line }, compact && { minHeight: 64, paddingRight: 10 }, edge > 0 && { paddingRight: 16 + edge }]}>
          <View style={styles.l1}>
            <Text numberOfLines={1} style={[styles.name, { color: t.ink, fontWeight: unread ? '700' : '600', fontSize: 17 * fs }]}>{roomName(r)}</Text>
            <Text style={[styles.time, { color: unread ? t.ink : t.soft, fontWeight: unread ? '600' : '400' }, compact && { fontSize: 12 }]}>{fmtTime(r.lastTs)}</Text>
          </View>
          <View style={styles.l2}>
            {tick && !draft && <Text style={[styles.tick, { color: tick === 'read' ? t.blue : tick === 'failed' ? t.red : t.soft }]}>{tick === 'pending' ? '◷' : tick === 'read' || tick === 'delivered' ? '✓✓' : tick === 'failed' ? '!' : '✓'}</Text>}
            <Text numberOfLines={compact ? 1 : 2} style={[styles.prev, { color: unread ? t.ink : t.soft, fontSize: 15 * fs, lineHeight: 20 * fs }]}>
              {r.typing.length ? <Text style={{ color: t.blue }}>typing…</Text> : draft ? <><Text style={{ color: t.red }}>Draft: </Text>{draft}</> : lastIsMissed(r) ? <Text style={{ color: t.red }}>{preview(r)}</Text> : preview(r)}
            </Text>
            {S.reminders[r.id] ? <Ionicons name="alarm" size={14} color={t.soft} /> : null}
            {S.muted.has(r.id) ? <Ionicons name="notifications-off" size={14} color={t.soft} /> : null}
            {isPinned(r) ? <Ionicons name="pin" size={14} color={t.soft} /> : null}
            {unread && <View style={[styles.badge, { backgroundColor: S.muted.has(r.id) ? t.soft : t.unread }]}><Text style={[styles.badgeTxt, { color: t.bg }]}>{r.unread || ''}</Text></View>}
          </View>
        </View>
      </Pressable>
    </ReanimatedSwipeable>
  );
});

/** The full chat list. In the new look it lives behind "Everything else" (a sheet on phones) and "All chats" on the open Duo. */
export function ChatList({ tab, onTab, embedded = false, onClose, focusSearch = false, home }: { tab: Tab; onTab: (t: Tab) => void; embedded?: boolean; onClose?: () => void; focusSearch?: boolean; home?: React.ReactNode }) {
  const v = useStore(); const t = useTheme(); const ins = useSafeAreaInsets(); const { width, height: winH } = useWindowDimensions();
  const strip = useStatusGutter(), side = useSides(), gut = home ? 0 : strip; // in the assistant's tabs the whole list stays clear of the Duo's strip
  const { single: collapsed, current } = useLayout();
  const topIns = onClose ? 14 : embedded ? 0 : getRootTop() >= 0 ? Math.min(ins.top, getRootTop()) : ins.top;
  const selected = collapsed ? null : current;
  const [kind, setKind] = useState<Kind>('all');
  const [q, setQ] = useState(''); const [archived, setArchived] = useState(false);
  const [more, setMore] = useState<Room | null>(null); const [remind, setRemind] = useState<Room | null>(null);
  const [newChat, setNewChat] = useState(false); const [num, setNum] = useState('');
  const [hits, setHits] = useState<{ room: Room; ev: MEvent }[]>([]); const [searching, setSearching] = useState(false);
  const fs = S.prefs.fontScale;

  useEffect(() => {
    const tick = () => { const due = dueReminders(); if (due.length) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); Alert.alert('⏰ Reminder', due.map(id => S.rooms.get(id) ? roomName(S.rooms.get(id)!) : 'Chat').join(', ')); } };
    tick(); const iv = setInterval(tick, 30e3); return () => clearInterval(iv);
  }, []);
  useEffect(() => {
    const term = q.trim(); if (term.length < 3) { setHits([]); return; }
    setSearching(true);
    const h = setTimeout(() => { searchMessages(term).then(setHits).catch(() => setHits([])).finally(() => setSearching(false)); }, 450);
    return () => clearTimeout(h);
  }, [q]);

  const { list, counts, archCount } = useMemo(() => {
    const all = visibleRooms();
    const inTab = all.filter(r => tab === 'all' || netOf(r) === tab);
    let list = archived ? inTab.filter(isArchived) : inTab.filter(r => !isArchived(r));
    if (kind === 'unread') list = list.filter(isUnread);
    if (kind === 'groups') list = list.filter(isGroup);
    const qq = q.trim().toLowerCase();
    if (qq) list = inTab.filter(r => roomName(r).toLowerCase().includes(qq) || others(r).some(id => memberName(r, id).toLowerCase().includes(qq)));
    const waits = (r: Room) => Number(!!home && isUnread(r) && !S.muted.has(r.id)); // in the assistant's Chats tab, people waiting come first
    list.sort((a, b) => (waits(b) - waits(a)) || (Number(isPinned(b)) - Number(isPinned(a))) || b.lastTs - a.lastTs);
    const counts: Record<string, number> = {};
    for (const n of Object.keys(NETS)) counts[n] = all.filter(r => netOf(r) === n && isUnread(r) && !isArchived(r)).length;
    counts.all = all.filter(r => isUnread(r) && !isArchived(r)).length;
    return { list, counts, archCount: inTab.filter(isArchived).length };
  }, [v, tab, kind, q, archived, !!home]);


  if (!S.token) return null;
  const open = (id: string) => { onClose?.(); setTimeout(() => openChat(id), onClose ? 250 : 0); };
  const title = archived ? 'Archived' : onClose ? 'Everything else' : embedded ? 'All chats' : tab === 'all' ? (home ? 'Chats' : 'Inbox') : NETS[tab].label;
  const starredView = kind === 'starred' && !archived && !q;
  const compact = false;

  const header = (
    <View style={{ paddingTop: topIns + 6 }}>
      <View style={{ paddingRight: gut }}>
      {(!embedded || onClose || archived) && <View style={styles.titleRow}>
        {archived && <Pressable onPress={() => setArchived(false)} hitSlop={12}><Ionicons name="chevron-back" size={30} color={t.ink} /></Pressable>}
        <Text style={[styles.title, { color: t.ink }]}>{title}</Text>
        {!archived && !embedded && !home && <ConnDots />}
        {!!home && !archived && <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center' }}>
          {(Object.keys(NETS) as Net[]).map(n => { const on = tab === n; return (
            <Pressable key={n} onPress={() => { Haptics.selectionAsync().catch(() => {}); onTab(on ? 'all' : n); }} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={on ? 'Show all chats' : `Only ${NETS[n].label}`} style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              {n === 'messenger' ? <MaterialCommunityIcons name="facebook-messenger" size={22} color={on ? t.accent : t.soft} /> : <Ionicons name={n === 'whatsapp' ? 'logo-whatsapp' : 'logo-instagram'} size={22} color={on ? t.accent : t.soft} />}
            </Pressable>); })}
          {home}
        </View>}
        {onClose && <Pressable onPress={onClose} hitSlop={10} style={{ marginLeft: 'auto', minHeight: 44, justifyContent: 'center' }}><Text style={{ color: t.accent, fontWeight: '600', fontSize: 16 }}>Close</Text></Pressable>}
      </View>}
      {!archived && !embedded && <ConnBanner />}
      <View style={[styles.search, { backgroundColor: t.fill }]}>
        <Ionicons name="search" size={17} color={t.soft} />
        <TextInput autoFocus={focusSearch} value={q} onChangeText={setQ} placeholder="Search chats and messages" placeholderTextColor={t.soft} style={{ flex: 1, color: t.ink, fontSize: 17 }} autoCorrect={false} returnKeyType="search" />
        {!!q && <Pressable onPress={() => setQ('')} hitSlop={10}><Ionicons name="close-circle" size={18} color={t.soft} /></Pressable>}
      </View>
      {!archived && !q && (
        <FlatList horizontal data={[...KINDS, ['new', '＋ New'] as [string, string]]} keyExtractor={k => k[0]} showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.kinds}
          renderItem={({ item: [k, label] }) => (
            <Pressable onPress={() => { Haptics.selectionAsync().catch(() => {}); if (k === 'new') setNewChat(true); else setKind(k as Kind); }}
              style={[styles.chip, { backgroundColor: kind === k ? t.primary : t.fill }]}>
              <Text style={{ color: kind === k ? t.primaryText : t.ink, fontWeight: '600', fontSize: 15 }}>{label}{k === 'unread' && counts.all ? ' ' + counts.all : ''}</Text>
            </Pressable>
          )} />
      )}
      </View>
      {!archived && !q && archCount > 0 && kind === 'all' && (
        <Pressable onPress={() => setArchived(true)} style={({ pressed }) => [styles.row, { backgroundColor: pressed ? t.fill : 'transparent' }]}>
          <View style={[styles.archIcon, { backgroundColor: t.fill }]}><Ionicons name="archive" size={24} color={t.ink} /></View>
          <View style={[styles.meta, { borderBottomColor: t.line, justifyContent: 'center' }]}>
            <View style={styles.l1}><Text style={[styles.name, { color: t.ink }]}>Archived</Text><Text style={[styles.time, { color: t.soft }]}>{archCount}</Text></View>
          </View>
        </Pressable>
      )}
      {!!q && list.length > 0 && <Text style={[styles.section, { color: t.soft }]}>CHATS</Text>}
      {!!S.status && <Text style={[styles.status, { color: t.soft }]}>{S.status}</Text>}
    </View>
  );
  const searchFooter = q.trim().length >= 3 ? (
    <View>
      <Text style={[styles.section, { color: t.soft }]}>MESSAGES{searching ? '  …' : ''}</Text>
      {!searching && !hits.length && <Text style={[styles.emptyTxt, { color: t.soft, paddingHorizontal: 20 }]}>No messages found</Text>}
      {hits.map(({ room: r, ev }) => (
        <Pressable key={ev.event_id} onPress={() => open(r.id)} style={({ pressed }) => [styles.row, { backgroundColor: pressed ? t.fill : 'transparent' }]}>
          <Avatar room={r} size={44} />
          <View style={[styles.meta, { borderBottomColor: t.line, minHeight: 64 }]}>
            <View style={styles.l1}><Text numberOfLines={1} style={[styles.name, { color: t.ink }]}>{roomName(r)}</Text><Text style={[styles.time, { color: t.soft }]}>{fmtTime(ev.origin_server_ts)}</Text></View>
            <Text numberOfLines={2} style={[styles.prev, { color: t.soft }]}>{ev.sender === S.userId ? 'You: ' : isGroup(r) ? memberName(r, ev.sender).split(' ')[0] + ': ' : ''}{bodyPreview(ev)}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  ) : undefined;

  const listPane = (
    <View style={{ flex: 1 }}>
      {starredView ? (
        <FlatList data={S.starred} keyExtractor={x => x.event} ListHeaderComponent={header} extraData={v}
          contentContainerStyle={{ paddingBottom: ins.bottom + 16 + (collapsed && !embedded && !home ? SWITCHER_SPACE : 0) }}
          ListEmptyComponent={<Text style={[styles.emptyTxt, { color: t.soft, textAlign: 'center', paddingTop: 40, paddingHorizontal: 30 }]}>No starred messages yet. Long-press a message → Star.</Text>}
          renderItem={({ item: x }) => {
            const r = S.rooms.get(x.room); if (!r) return null;
            return (
              <Pressable onPress={() => open(r.id)} style={({ pressed }) => [styles.row, { backgroundColor: pressed ? t.fill : 'transparent' }]}>
                <Avatar room={r} size={44} />
                <View style={[styles.meta, { borderBottomColor: t.line, minHeight: 64 }]}>
                  <View style={styles.l1}><Text numberOfLines={1} style={[styles.name, { color: t.ink }]}>{roomName(r)}</Text><Text style={[styles.time, { color: t.soft }]}>{fmtTime(x.ts)}</Text></View>
                  <Text numberOfLines={2} style={[styles.prev, { color: t.soft }]}>⭐ {x.sender === S.userId ? 'You: ' : ''}{x.body}</Text>
                </View>
              </Pressable>
            );
          }} />
      ) : (
        <FlatList automaticallyAdjustsScrollIndicatorInsets={false} 
          data={list} keyExtractor={r => r.id} extraData={[v, selected]}
          renderItem={({ item, index }) => <Row edge={index === 0 ? gut : 0} r={item} t={t} open={open} onMore={setMore} selected={item.id === selected} fs={fs} v={v} compact={compact} />}
          ListHeaderComponent={header} ListFooterComponent={searchFooter}
          ListEmptyComponent={q ? undefined : (
            <View style={styles.empty}>
              {!S.ready ? <><ActivityIndicator /><Text style={[styles.emptyTxt, { color: t.soft }]}>Syncing your chats…</Text></>
                : <Text style={[styles.emptyTxt, { color: t.soft }]}>{kind === 'unread' ? 'All caught up ✓' : 'No chats yet'}</Text>}
            </View>
          )}
          contentContainerStyle={{ paddingBottom: ins.bottom + 16 + (collapsed && !embedded && !home ? SWITCHER_SPACE : 0) }}
          keyboardDismissMode="on-drag" initialNumToRender={14} windowSize={11}
        />
      )}
      {/* Duo open: these live in iOS's native side bar instead (DuoBar). */}
      {collapsed && !embedded && !home && <AppSwitcher current={tab} counts={counts} onSelect={k => k === 'accounts' ? openDetail('/accounts') : onTab(k)} />}
    </View>
  );

  return (
    <View style={[{ flex: 1, backgroundColor: t.bg }, home ? { paddingLeft: side.left, paddingRight: side.right } : null]}>
      {listPane}

      {/* chat actions */}
      <Sheet visible={!!more} onClose={() => setMore(null)} title={more ? roomName(more) : ''}>
        {more && <SheetGroup>
          <SheetItem label={isPinned(more) ? 'Unpin' : 'Pin'} icon={<Ionicons name="pin" size={20} color={t.ink} />} onPress={() => { setTag(more, 'm.favourite', !isPinned(more)); setMore(null); }} />
          <SheetItem label={isUnread(more) ? 'Mark as read' : 'Mark as unread'} icon={<Ionicons name="mail-unread" size={20} color={t.ink} />} onPress={() => { isUnread(more) ? markRead(more) : setMarkedUnread(more, true); setMore(null); }} />
          <SheetItem label={S.muted.has(more.id) ? 'Unmute' : 'Mute notifications'} icon={<Ionicons name={S.muted.has(more.id) ? 'notifications' : 'notifications-off'} size={20} color={t.ink} />} onPress={() => { setMuted(more, !S.muted.has(more.id)).catch(() => Alert.alert('Could not change mute')); setMore(null); }} />
          <SheetItem label={S.reminders[more.id] ? 'Reminder: ' + fmtWhen(S.reminders[more.id]) : 'Remind me'} icon={<Ionicons name="alarm" size={20} color={t.ink} />} onPress={() => { const m = more; setMore(null); setTimeout(() => setRemind(m), 250); }} />
          <SheetItem label={isArchived(more) ? 'Unarchive' : 'Archive'} last icon={<Ionicons name="archive" size={20} color={t.ink} />} onPress={() => { setTag(more, 'm.lowpriority', !isArchived(more)); setMore(null); }} />
        </SheetGroup>}
      </Sheet>
      <Sheet visible={!!remind} onClose={() => setRemind(null)} title={remind ? 'Remind me about ' + roomName(remind) : ''}>
        {remind && <SheetGroup>
          {quickTimes().map(([label, ts]) => <SheetItem key={label} label={label} onPress={() => { setReminder(remind, ts); setRemind(null); }} />)}
          {S.reminders[remind.id] ? <SheetItem label="Remove reminder" danger last onPress={() => { setReminder(remind, null); setRemind(null); }} /> : null}
        </SheetGroup>}
      </Sheet>
      <Sheet visible={newChat} onClose={() => setNewChat(false)} title="New WhatsApp chat">
        <TextInput value={num} onChangeText={setNum} placeholder="Phone number with country code, e.g. +91 98765 43210" placeholderTextColor={t.soft} keyboardType="phone-pad"
          style={[styles.numInput, { backgroundColor: t.dark ? '#2C2C2E' : '#fff', color: t.ink }]} autoFocus />
        <Pressable onPress={async () => {
          try {
            const digits = await startWhatsAppChat(num); setNewChat(false); setNum('');
            const known = new Set(S.rooms.keys()); const t0 = Date.now();
            const iv = setInterval(() => {
              const hit = [...S.rooms.values()].find(x => (!known.has(x.id) || x.events.length) && others(x).some(id => id.includes(digits)));
              if (hit) { clearInterval(iv); open(hit.id); } else if (Date.now() - t0 > 20e3) { clearInterval(iv); Alert.alert('Started', 'Check the WhatsApp setup chat (Accounts) for the reply.'); }
            }, 1500);
          } catch (e: any) { Alert.alert('Could not start chat', e.message || ''); }
        }} style={[styles.bigBtn, { backgroundColor: t.primary }]}><Text style={{ color: t.primaryText, fontWeight: '700', fontSize: 17 }}>Start chat</Text></Pressable>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 6 },
  title: { fontSize: 32, fontFamily: FONT_TITLE, fontWeight: '700', letterSpacing: -0.6 },
  search: { marginHorizontal: 16, marginTop: 10, height: 46, borderRadius: 16, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  kinds: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  section: { fontSize: 13, fontWeight: '600', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, gap: 12 },
  meta: { flex: 1, paddingVertical: 12, paddingRight: 16, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 76 },
  l1: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  name: { flex: 1, fontSize: 17 },
  time: { fontSize: 14 },
  l2: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  prev: { flex: 1, fontSize: 15, lineHeight: 20 },
  tick: { fontSize: 13, fontWeight: '600' },
  badge: { minWidth: 22, height: 22, borderRadius: 8, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeTxt: { fontSize: 13, fontWeight: '700' },
  archIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  status: { textAlign: 'center', fontSize: 13, paddingBottom: 6 },
  empty: { alignItems: 'center', paddingTop: 60, gap: 10 },
  emptyTxt: { fontSize: 16 },
  actions: { flexDirection: 'row' },
  act: { width: 78, alignItems: 'center', justifyContent: 'center', gap: 4 },
  actTxt: { color: '#fff', fontSize: 12, fontWeight: '600' },
  numInput: { height: 50, borderRadius: 16, paddingHorizontal: 14, fontSize: 17, marginBottom: 10 },
  bigBtn: { height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
});
