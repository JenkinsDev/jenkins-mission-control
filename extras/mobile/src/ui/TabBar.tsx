import type { StyleProp, ViewStyle } from 'react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from './Icon';
import { colors, fontFamilies, minTouch, radii, spacing } from './theme';

export interface TabItem {
  value: string;
  label: string;
  icon: IconName;
  badge?: number;
}

export interface TabBarProps {
  items: readonly TabItem[];
  value: string;
  onChange: (value: string) => void;
  style?: StyleProp<ViewStyle>;
}

export function TabBar({ items, value, onChange, style }: TabBarProps) {
  return (
    <View style={[styles.nav, style]}>
      {items.map((item) => {
        const selected = item.value === value;
        const badge = item.badge !== undefined && item.badge > 0 ? String(item.badge) : null;
        return (
          <Pressable
            key={item.value}
            style={styles.tab}
            onPress={() => onChange(item.value)}
            accessibilityRole="tab"
            accessibilityLabel={
              badge ? `${item.label}, ${item.badge} waiting` : item.label
            }
            accessibilityState={{ selected }}
          >
            <View style={styles.pill}>
              {/* Android draws square corners when a background is added to a view
                  that started without one, so the highlight is its own view. */}
              {selected ? <View style={styles.pillSelected} /> : null}
              <Icon name={item.icon} color={selected ? colors.tabSelectedIcon : colors.dim} />
              {badge ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{badge}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.label, selected ? styles.labelSelected : null]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  nav: {
    flexDirection: 'row',
    paddingTop: spacing.x8,
    paddingHorizontal: spacing.x8,
    paddingBottom: spacing.x8,
    backgroundColor: colors.dock,
    borderTopWidth: 1,
    borderTopColor: colors.panelBorder,
  },
  tab: {
    flex: 1,
    minHeight: minTouch,
    alignItems: 'center',
    gap: 3,
  },
  pill: {
    width: 56,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillSelected: {
    ...StyleSheet.absoluteFill,
    borderRadius: 10,
    backgroundColor: colors.tabSelectedPill,
  },
  label: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.dim,
  },
  labelSelected: {
    color: colors.text,
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: 8,
    minWidth: 17,
    height: 17,
    borderRadius: radii.badge,
    paddingHorizontal: spacing.x4,
    backgroundColor: colors.blocked,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 11,
    lineHeight: 14,
    color: colors.badgeText,
  },
});
