import { router, useLocalSearchParams } from 'expo-router';
import { EventSheet } from '@/assist/EventSheet';
import { Guard } from '@/assist/Guard';
import { useAssist } from '@/assist/store';

export default function EventPage() { const { id } = useLocalSearchParams<{ id: string }>(), { data } = useAssist(); return <Guard><EventSheet ev={data?.events.find(e => e.id === id) || null} onClose={() => router.back()} /></Guard>; }
