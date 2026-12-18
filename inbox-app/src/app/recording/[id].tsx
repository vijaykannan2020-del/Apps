import { useLocalSearchParams } from 'expo-router';
import { Guard } from '@/assist/Guard';
import { RecordingSheet } from '@/assist/Desk';

export default function RecordingPage() { const { id } = useLocalSearchParams<{ id: string }>(); return <Guard><RecordingSheet id={id} /></Guard>; }
