import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { Icon, fontFamilies, rd } from '../../ui';
import type { IconName } from '../../ui';

// Redesign pieces shared by the Pair, Machines and Developer screens. The header follows the
// web screen's (src/screens/web/index.tsx), the rows follow the + sheet's chooser rows.

export function PageHeader({
  title,
  subtitle,
  onBack,
  topInset,
  transparent = false,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  topInset: number;
  /** Leaves the bar unfilled, for a page that draws its own background behind it. */
  transparent?: boolean;
}) {
  return (
    <View
      style={[
        styles.header,
        transparent ? styles.headerTransparent : null,
        { paddingTop: 6 + topInset },
      ]}
    >
      <Pressable
        style={styles.headerButton}
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={6}
      >
        <Icon name="back" size={18} color={rd.text} />
      </Pressable>
      <View style={styles.who}>
        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function CardRow({
  icon,
  iconColor = rd.text,
  title,
  description,
  descriptionLines,
  trailing,
  divider = false,
  onPress,
}: {
  icon: IconName;
  iconColor?: string;
  title: string;
  description?: string;
  descriptionLines?: number;
  trailing?: ReactNode;
  divider?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.row, divider ? styles.rowDivider : null]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={description ? `${title}, ${description}` : title}
    >
      <View style={styles.rowIcon}>
        <Icon name={icon} size={20} color={iconColor} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        {description ? (
          <Text style={styles.rowDescription} numberOfLines={descriptionLines}>
            {description}
          </Text>
        ) : null}
      </View>
      {trailing}
    </Pressable>
  );
}

/** The + sheet's go button in its quieter fill. */
export function SecondaryButton({
  label,
  icon,
  onPress,
  style,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      style={[styles.secondary, style]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {icon ? <Icon name={icon} size={18} color={rd.text} /> : null}
      <Text style={styles.secondaryText}>{label}</Text>
    </Pressable>
  );
}

export const pageStyles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: rd.phone,
  },
  content: {
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 12,
  },
});

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 10,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(11,12,20,0.94)',
  },
  headerTransparent: {
    backgroundColor: 'transparent',
  },
  headerButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: rd.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  who: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 16,
    lineHeight: 21,
    color: rd.text,
  },
  subtitle: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    backgroundColor: rd.card,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  rowIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15.5,
    lineHeight: 21,
    color: rd.text,
  },
  rowDescription: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: rd.dim,
  },
  secondary: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    height: 50,
    marginTop: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15.5,
    lineHeight: 21,
    color: rd.text,
  },
});
