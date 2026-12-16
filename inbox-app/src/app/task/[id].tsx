import { router, useLocalSearchParams } from 'expo-router';
import { Guard } from '@/assist/Guard';
import { TaskSheet } from '@/assist/TaskSheet';

export default function TaskPage() { const { id } = useLocalSearchParams<{ id: string }>(); return <Guard><TaskSheet id={id} onClose={() => router.back()} /></Guard>; }
