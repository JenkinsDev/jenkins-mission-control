import { StyleSheet, Text, View } from 'react-native';

import { ansiColors, colors, fontFamilies, spaceMarkColors } from './theme';

export interface SpaceMarkProps {
  name: string;
  color?: string | null;
  size?: number;
}

export function resolveSpaceColor(color?: string | null): string {
  const value = color?.trim();
  if (!value) return spaceMarkColors.ansi6;
  if (value.startsWith('#')) return value;
  const token = value.toLowerCase();
  const mark = spaceMarkColors[token];
  if (mark) return mark;
  const ansi = /^ansi(\d+)$/.exec(token);
  if (ansi) {
    const index = Number(ansi[1]);
    return ansiColors[index] ?? spaceMarkColors.ansi6;
  }
  return spaceMarkColors.ansi6;
}

export function SpaceMark({ name, color, size = 30 }: SpaceMarkProps) {
  const letter = Array.from(name.trim())[0]?.toUpperCase() ?? '?';
  return (
    <View
      style={[
        styles.square,
        {
          width: size,
          height: size,
          borderRadius: size * 0.3,
          backgroundColor: resolveSpaceColor(color),
        },
      ]}
    >
      <Text style={[styles.letter, { fontSize: Math.round(size * 0.47) }]}>{letter}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  square: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  letter: {
    fontFamily: fontFamilies.semiBold,
    color: colors.white,
    textAlign: 'center',
  },
});
