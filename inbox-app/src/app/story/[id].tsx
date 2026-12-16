import { router, useLocalSearchParams } from 'expo-router';
import { Guard } from '@/assist/Guard';
import { StorySheet } from '@/assist/StorySheet';

export default function StoryPage() { const { id } = useLocalSearchParams<{ id: string }>(); return <Guard><StorySheet key={id} id={id} onClose={() => router.back()} /></Guard>; }
