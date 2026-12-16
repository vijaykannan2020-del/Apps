// Keeps the calendar and places up to date: when the app opens, comes back, and every few minutes while open.
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { getData, refresh } from './store';
import { syncCalendar } from './calendar';
import { syncPlaces } from './places';

export function useAssistSync(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const go = async () => { if (AppState.currentState !== 'active' || !getData()) return; await Promise.allSettled([syncCalendar(), getData()?.settings.sees.places ? syncPlaces() : null]); };
    go(); const h = setInterval(go, 5 * 60e3);
    const s = AppState.addEventListener('change', x => { if (x === 'active') refresh().then(go); });
    return () => { clearInterval(h); s.remove(); };
  }, [on]);
}
