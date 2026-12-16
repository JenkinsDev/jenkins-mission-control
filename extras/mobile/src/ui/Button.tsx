import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, Text } from 'react-native';

import { Icon, type IconName } from './Icon';
import { colors, fontFamilies, minTouch, radii } from './theme';

export type ButtonVariant = 'primary' | 'plain';

export interface ButtonProps {
  label: string;
  variant?: ButtonVariant;
  icon?: IconName;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  variant = 'plain',
  icon,
  onPress,
  disabled = false,
  style,
}: ButtonProps) {
  const primary = variant === 'primary';
  const color = primary ? colors.onAccent : colors.text;
  return (
    <Pressable
      style={({ pressed }) => [
        styles.base,
        primary ? styles.primary : styles.plain,
        disabled ? styles.disabled : pressed ? styles.pressed : null,
        style,
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      {icon ? <Icon name={icon} color={color} /> : null}
      <Text style={[styles.label, primary ? styles.primaryLabel : styles.plainLabel]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: minTouch,
    paddingHorizontal: 18,
    borderRadius: radii.button,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
  },
  primary: {
    backgroundColor: colors.accentFill,
    borderColor: colors.accentFill,
  },
  plain: {
    backgroundColor: colors.raised,
    borderColor: colors.line,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.7,
  },
  label: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 20,
  },
  primaryLabel: {
    fontFamily: fontFamilies.semiBold,
    color: colors.onAccent,
  },
  plainLabel: {
    color: colors.text,
  },
});
