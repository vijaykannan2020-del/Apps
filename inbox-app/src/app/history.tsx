import { router } from 'expo-router';
import { Guard } from '@/assist/Guard';
import { History } from '@/assist/History';

export default function HistoryPage() { return <Guard><History visible onClose={() => router.back()} /></Guard>; }
