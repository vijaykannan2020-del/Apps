// Left column of the split view: the assistant (Today, Chats, Feed, Life), or only the chats for family members.
import { useRef } from 'react';
import { View, Dimensions } from 'react-native';
import { setSidebarRight, useLayout, setListTab, setCollapsed } from '@/lib/layout';
import { Home } from '@/assist/Home';

export function Sidebar({ standalone = false }: { standalone?: boolean }) {
  useLayout(); // re-measure when the pose changes
  const ref = useRef<any>(null);
  // Work out one-column vs side by side from the real layout: iOS only reports changes, not the starting state
  // (opening the app already unfolded sent nothing, so it was wrongly treated as folded).
  const measure = () => !standalone && ref.current?.measureInWindow((x: number, _y: number, w: number) => {
    setSidebarRight(x + w);
    if (w > 0) setCollapsed(w >= Dimensions.get('window').width - 2);
  });
  return (
    <View ref={ref} style={{ flex: 1 }} onLayout={() => { measure(); setTimeout(measure, 300); }}>
      <Home />
    </View>
  );
}
