import { router, useLocalSearchParams } from 'expo-router';
import { EventSheet } from '@/assist/EventSheet';
import { Guard } from '@/assist/Guard';
import { useNamed } from '@/assist/calendar';
import { useAssist } from '@/assist/store';

export default function EventPage() { const { id } = useLocalSearchParams<{ id: string }>(), { data } = useAssist(), events = useNamed(data?.events); return <Guard><EventSheet ev={events.find(e => e.id === id) || null} onClose={() => router.back()} /></Guard>; }
