// Two blocks of the dashboard: money (bills ahead, this month by kind) and orders on their way.
import { Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTheme, FONT_TITLE } from '@/lib/theme';
import { Card, dayName, Note, Title } from './bits';
import { Press } from './motion';
import { call, Spend, useAssist } from './store';

export const usd = (n: number) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const cap = (s: string) => s[0].toUpperCase() + s.slice(1), KIND: Record<string, string> = { bill: 'Bill', purchase: 'Bought', refund: 'Refund', subscription: 'Subscription' };
const STATUS: Record<string, string> = { ordered: 'Ordered', shipped: 'On its way', out: 'Out for delivery', delivered: 'Delivered', delayed: 'Delayed', return: 'Return started', refunded: 'Refunded' };
function Bars({ by }: { by: { area: string; amount: number }[] }) { const t = useTheme(); return <>{by.map(b => <View key={b.area} style={{ gap: 4 }}><View style={{ flexDirection: 'row' }}><Text style={{ flex: 1, color: t.ink, fontSize: 15 }}>{cap(b.area)}</Text><Text style={{ color: t.ink, fontSize: 15, fontWeight: '600' }}>{usd(b.amount)}</Text></View><View style={{ height: 6, borderRadius: 3, backgroundColor: t.fill }}><View style={{ height: 6, borderRadius: 3, backgroundColor: t.accent, width: `${Math.max(3, Math.round(b.amount / Math.max(1, by[0].amount) * 100))}%` }} /></View></View>)}</>; }
function Bill({ b }: { b: Spend }) { const t = useTheme(); return <View style={{ flexDirection: 'row', alignItems: 'center' }}><View style={{ flex: 1 }}><Text style={{ color: t.ink, fontSize: 15, fontWeight: '600' }}>{b.who}</Text><Text style={{ color: t.soft, fontSize: 13 }}>Due {dayName(b.due!).toLowerCase()}{b.autopay ? ' · paid by itself' : ''}</Text></View><Text style={{ color: t.ink, fontSize: 15, fontWeight: '600' }}>{usd(b.amount)}</Text></View>; }

/** On Today: the month so far and the next bills. Tap for where the money went. */
export function MoneyBlock() {
  const { data } = useAssist(), t = useTheme(), m = data?.money; if (!m || (!(m.month > 0) && !m.due.length && !m.recent.length)) return null;
  return (<><Title>Money</Title>
    <Press deep={0.985} onPress={() => router.push('/money')} accessibilityRole="button" accessibilityLabel="Money: see where it went" style={{ backgroundColor: t.surface, borderRadius: 26, padding: 16, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}><View style={{ flex: 1 }}><Text style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 30 }}>{usd(m.month)}</Text><Text style={{ color: t.soft, fontSize: 14 }}>Spent this month{m.last > 0 ? ` · last month ${usd(m.last)}` : ''}</Text></View><Ionicons name="chevron-forward" size={18} color={t.soft} /></View>
      <Bars by={m.by.slice(0, 3)} />
      {m.due.length > 0 && <View style={{ borderTopWidth: 0.5, borderTopColor: t.line, paddingTop: 10, gap: 8 }}>{m.due.slice(0, 3).map(b => <Bill key={b.id} b={b} />)}</View>}
    </Press></>);
}
export function OrdersBlock() {
  const { data } = useAssist(), t = useTheme(), orders = data?.orders || []; if (!orders.length) return null;
  return (<><Title>Orders</Title><Card>{orders.slice(0, 6).map((o, i) => (
    <Pressable key={o.id} onPress={() => Alert.alert(o.what, `${o.store} · ${STATUS[o.status] || o.status}`, [...(o.link ? [{ text: 'Open the order page', onPress: () => { Linking.openURL(o.link!).catch(() => {}); } }] : []), { text: 'Remove from the list', style: 'destructive' as const, onPress: () => { call('/order/hide', { id: o.id }).catch(() => {}); } }, { text: 'Cancel', style: 'cancel' as const }])} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: i === Math.min(orders.length, 6) - 1 ? 0 : 0.5, borderBottomColor: t.line }}>
      <Ionicons name={o.status === 'delivered' ? 'checkmark-circle-outline' : o.status === 'delayed' ? 'alert-circle-outline' : 'cube-outline'} size={22} color={o.status === 'delayed' ? t.red : t.soft} />
      <View style={{ flex: 1 }}><Text numberOfLines={2} style={{ color: t.ink, fontSize: 16, lineHeight: 21, fontWeight: '600' }}>{o.what}</Text><Text numberOfLines={1} style={{ color: o.status === 'delayed' ? t.red : t.soft, fontSize: 14, marginTop: 1 }}>{[o.store, STATUS[o.status] || o.status, o.eta && !/delivered|refunded/.test(o.status) ? `arrives ${dayName(o.eta).toLowerCase()}` : ''].filter(Boolean).join(' · ')}</Text></View>
    </Pressable>))}</Card></>);
}
/** The money page: bills ahead, this month by kind, and each amount with where it went. */
export function MoneyPage() {
  const { data } = useAssist(), t = useTheme(), ins = useSafeAreaInsets(), m = data?.money;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingLeft: 16 + ins.left, paddingRight: 16 + ins.right, paddingBottom: 40, gap: 14, width: '100%', maxWidth: 680, alignSelf: 'center' }}>
      {!m ? <Card><Note t={t} text="Money is switched off, or Gmail is not connected. Open Settings at the top right of Today." /></Card> : <>
        <Card style={{ padding: 16, gap: 12 }}><View><Text style={{ color: t.ink, fontFamily: FONT_TITLE, fontWeight: '700', fontSize: 34 }}>{usd(m.month)}</Text><Text style={{ color: t.soft, fontSize: 14 }}>Spent this month{m.last > 0 ? ` · last month ${usd(m.last)}` : ''}</Text></View><Bars by={m.by} />{!m.by.length && <Text style={{ color: t.soft, fontSize: 15 }}>No receipts found yet this month.</Text>}</Card>
        {m.due.length > 0 && <><Text accessibilityRole="header" style={{ color: t.soft, fontSize: 15, fontWeight: '600', marginLeft: 4 }}>Bills ahead</Text><Card style={{ padding: 16, gap: 12 }}>{m.due.map(b => <Bill key={b.id} b={b} />)}</Card></>}
        {m.recent.length > 0 && <><Text accessibilityRole="header" style={{ color: t.soft, fontSize: 15, fontWeight: '600', marginLeft: 4 }}>Where it went</Text><Card>{m.recent.map((x, i) => (
          <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11, borderBottomWidth: i === m.recent.length - 1 ? 0 : 0.5, borderBottomColor: t.line }}>
            <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: t.ink, fontSize: 16, fontWeight: '600' }}>{x.who}</Text><Text style={{ color: t.soft, fontSize: 13 }}>{[dayName(x.at), KIND[x.type] || x.type, cap(x.area)].join(' · ')}</Text></View>
            <Text style={{ color: x.type === 'refund' ? (t.dark ? '#8FE0B0' : '#0C7240') : t.ink, fontSize: 16, fontWeight: '600' }}>{x.type === 'refund' ? '+' : ''}{usd(x.amount)}</Text>
          </View>))}</Card></>}
        <Text style={{ color: t.soft, fontSize: 13, lineHeight: 18, marginLeft: 4 }}>Only what receipts and bills in your email show. It is not your bank, so cash and many card payments are missing.</Text>
      </>}
    </ScrollView>
  );
}
