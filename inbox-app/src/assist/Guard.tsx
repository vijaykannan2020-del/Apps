// If one part of the app fails, only that part stops: the rest, above all your chats, goes on working.
import { Component, ReactNode } from 'react';
import { View, Text } from 'react-native';
import { useTheme } from '@/lib/theme';
import { Btn } from './bits';

function Sorry({ again }: { again: () => void }) { const t = useTheme(); return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32, backgroundColor: t.bg }}><Text style={{ color: t.ink, fontSize: 17, lineHeight: 25, textAlign: 'center' }}>This page could not open. The rest of the app still works.</Text><Btn main label="Try again" onPress={again} /></View>; }
export class Guard extends Component<{ children: ReactNode; quiet?: boolean }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: unknown) { console.warn('Guard', e); }
  render() { return this.state.bad ? (this.props.quiet ? null : <Sorry again={() => this.setState({ bad: false })} />) : this.props.children; }
}
