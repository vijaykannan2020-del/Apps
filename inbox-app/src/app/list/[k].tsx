import { Stack, useLocalSearchParams } from 'expo-router';
import { Guard } from '@/assist/Guard';
import { Lists } from '@/assist/Lists';
import { LIST, ListKey } from '@/assist/lists';

export default function ListPage() { const { k } = useLocalSearchParams<{ k: string }>(), key = (k in LIST ? k : 'all') as ListKey; return <Guard><Stack.Screen options={{ title: LIST[key] }} /><Lists k={key} /></Guard>; }
