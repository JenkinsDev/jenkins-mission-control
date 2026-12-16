import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from './Icon';
import { colors, fontFamilies, minTouch, radii, spacing } from './theme';

export interface KeyRowKey {
  id: string;
  label?: string;
  icon?: IconName;
  wide?: boolean;
  accessibilityLabel: string;
}

export interface KeyRowProps {
  keys: readonly KeyRowKey[];
  onKey: (id: string) => void;
}

export function KeyRow({ keys, onKey }: KeyRowProps) {
  return (
    <View style={styles.row}>
      {keys.map((key) => (
        <Pressable
          key={key.id}
          style={({ pressed }) => [
            styles.key,
            key.wide ? styles.wide : styles.normal,
            pressed ? styles.pressed : null,
          ]}
          onPress={() => onKey(key.id)}
          accessibilityRole="button"
          accessibilityLabel={key.accessibilityLabel}
        >
          {key.icon ? <Icon name={key.icon} size={20} color={colors.text} /> : null}
          {key.label ? (
            <Text style={styles.label} numberOfLines={2}>
              {key.label}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: spacing.x8,
  },
  key: {
    minHeight: minTouch,
    borderRadius: radii.key,
    backgroundColor: colors.raised,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x4,
    paddingHorizontal: spacing.x4,
  },
  normal: {
    flex: 1,
  },
  wide: {
    flex: 2,
  },
  pressed: {
    opacity: 0.7,
  },
  label: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
    textAlign: 'center',
  },
});
