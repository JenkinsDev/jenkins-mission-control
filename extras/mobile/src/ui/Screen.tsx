import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Backdrop } from './Backdrop';
import { useInTabs } from './page';
import { colors } from './theme';

export interface ScreenProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  backdrop?: boolean;
  /** Keeps content clear of the system bars. Pages that scroll use usePageInsets instead. */
  insets?: boolean;
  /** Fades content out behind the clock and the system buttons. */
  scrim?: boolean;
}

const SCRIM_FADE = 14;

function Scrim({ edge, height }: { edge: 'top' | 'bottom'; height: number }) {
  const id = `scrim-${edge}`;
  return (
    <Svg style={[styles.scrim, { height, [edge]: 0 }]} width="100%" height={height} pointerEvents="none">
      <Defs>
        <LinearGradient id={id} x1="0" y1={edge === 'top' ? '0' : '1'} x2="0" y2={edge === 'top' ? '1' : '0'}>
          <Stop offset="0" stopColor={colors.background} stopOpacity={1} />
          <Stop offset="0.7" stopColor={colors.background} stopOpacity={0.97} />
          <Stop offset="1" stopColor={colors.background} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

export function Screen({
  children,
  style,
  backdrop = true,
  insets = false,
  scrim = !insets,
}: ScreenProps) {
  const safe = useSafeAreaInsets();
  const inTabs = useInTabs();
  return (
    <View style={[styles.root, style]}>
      {backdrop && <Backdrop />}
      <View
        style={[
          styles.content,
          { paddingLeft: safe.left, paddingRight: safe.right },
          insets ? { paddingTop: safe.top, paddingBottom: safe.bottom } : null,
        ]}
      >
        {scrim ? <View style={styles.content}>{children}</View> : children}
        {scrim && safe.top > 0 ? <Scrim edge="top" height={safe.top + SCRIM_FADE} /> : null}
        {scrim && !inTabs && safe.bottom > 0 ? (
          <Scrim edge="bottom" height={safe.bottom + SCRIM_FADE} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
  },
  scrim: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
});
