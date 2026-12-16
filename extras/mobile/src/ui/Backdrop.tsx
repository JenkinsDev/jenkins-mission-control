import { useState } from 'react';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { colors } from './theme';

const NIGHT = require('../../assets/night.jpg');
const IMAGE_ASPECT = 2576 / 1507;

export interface BackdropProps {
  style?: StyleProp<ViewStyle>;
}

export function Backdrop({ style }: BackdropProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((previous) =>
      previous.width === width && previous.height === height ? previous : { width, height },
    );
  };

  const imageWidth = size.height * IMAGE_ASPECT;
  const left = (size.width - imageWidth) * 0.73;

  return (
    <View style={[styles.root, style]} onLayout={onLayout} pointerEvents="none">
      {size.height > 0 && (
        <Image
          source={NIGHT}
          style={{
            position: 'absolute',
            top: 0,
            left,
            width: imageWidth,
            height: size.height,
          }}
          resizeMode="stretch"
        />
      )}
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id="backdrop-shade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.backdropBase} stopOpacity={0.2} />
            <Stop offset="0.45" stopColor={colors.backdropBase} stopOpacity={0.4} />
            <Stop offset="1" stopColor={colors.backdropShadeEnd} stopOpacity={0.8} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#backdrop-shade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.backdropBase,
    overflow: 'hidden',
  },
});
