import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, spacing, typography } from './theme';

export type RowTitleWeight = 'regular' | 'medium' | 'semibold';
export type RowAlign = 'flex-start' | 'center';

export interface RowProps {
  title: string;
  leading?: ReactNode;
  description?: string;
  subtitle?: string;
  meta?: string;
  trailing?: ReactNode;
  children?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  divider?: boolean;
  titleWeight?: RowTitleWeight;
  titleLines?: number;
  descriptionLines?: number;
  align?: RowAlign;
  style?: StyleProp<ViewStyle>;
}

const TITLE_STYLES = {
  regular: { ...typography.body, color: colors.text },
  medium: { ...typography.medium, color: colors.text },
  semibold: { ...typography.label, color: colors.text },
} as const;

export function Row({
  title,
  leading,
  description,
  subtitle,
  meta,
  trailing,
  children,
  onPress,
  disabled = false,
  divider = true,
  titleWeight = 'medium',
  titleLines = 2,
  descriptionLines = 1,
  align = 'flex-start',
  style,
}: RowProps) {
  const body = (
    <>
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={styles.body}>
        <View style={styles.titleLine}>
          <Text
            style={[TITLE_STYLES[titleWeight], styles.title]}
            numberOfLines={titleLines}
            ellipsizeMode="tail"
          >
            {title}
          </Text>
          {meta ? <Text style={styles.meta}>{meta}</Text> : null}
        </View>
        {description ? (
          <Text
            style={styles.description}
            numberOfLines={descriptionLines}
            ellipsizeMode="tail"
          >
            {description}
          </Text>
        ) : null}
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={descriptionLines} ellipsizeMode="tail">
            {subtitle}
          </Text>
        ) : null}
        {children}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </>
  );

  const containerStyle = [
    styles.row,
    align === 'center' ? styles.rowCenter : styles.rowTop,
    divider ? styles.divider : null,
    disabled ? styles.disabled : null,
    style,
  ];

  if (onPress) {
    return (
      <Pressable
        style={({ pressed }) => [containerStyle, pressed && !disabled ? styles.pressed : null]}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
      >
        {body}
      </Pressable>
    );
  }

  return <View style={containerStyle}>{body}</View>;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.x12,
    paddingVertical: 11,
    paddingHorizontal: spacing.panelPadding,
    width: '100%',
  },
  rowTop: {
    alignItems: 'flex-start',
  },
  rowCenter: {
    alignItems: 'center',
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  pressed: {
    opacity: 0.7,
  },
  disabled: {
    opacity: 0.5,
  },
  leading: {
    alignItems: 'center',
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  title: {
    flex: 1,
    minWidth: 0,
  },
  meta: {
    ...typography.small,
    color: colors.dim,
  },
  description: {
    ...typography.small,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
  },
  subtitle: {
    ...typography.small,
    color: colors.dim,
  },
  trailing: {
    alignItems: 'center',
  },
});
