import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Guard } from '@/assist/Guard';
import { Lists } from '@/assist/Lists';
import { Life } from '@/assist/Life';
import { OrdersBlock } from '@/assist/Blocks';
import { LIST, ListKey } from '@/assist/lists';

export default function ListPage() {
  const { k } = useLocalSearchParams<{ k: string }>(), ins = useSafeAreaInsets();
  if (k === 'life') return <Guard><Stack.Screen options={{ title: 'Week and family' }} /><Life page /></Guard>;
  if (k === 'orders') return <Guard><Stack.Screen options={{ title: 'Orders' }} /><ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: ins.bottom + 28 }}><OrdersBlock empty /></ScrollView></Guard>;
  const key = (k in LIST ? k : 'all') as ListKey; return <Guard><Stack.Screen options={{ title: LIST[key] }} /><Lists k={key} /></Guard>;
}
