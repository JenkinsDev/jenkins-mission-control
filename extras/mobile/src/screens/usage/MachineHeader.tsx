import { StyleSheet, Text, View } from 'react-native';

import { colors, spacing, typography } from '../../ui';
import { ageText, type UsageSection } from './format';

export interface MachineHeaderProps {
  section: UsageSection;
  now: number;
}

function accountsLabel(count: number): string {
  return `${count} ${count === 1 ? 'account' : 'accounts'}`;
}

export function MachineHeader({ section, now }: MachineHeaderProps) {
  const meta = section.notice
    ? section.status === 'unauthorised'
      ? 'Needs pairing again'
      : 'Offline'
    : [accountsLabel(section.count), ageText(section.newest, now)].filter(Boolean).join(' · ');
  return (
    <View style={styles.header}>
      <View
        style={[
          styles.dot,
          { backgroundColor: section.online ? colors.working : colors.idle },
        ]}
      />
      <Text style={styles.name}>{section.name}</Text>
      <Text style={styles.meta}>{meta}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
    paddingHorizontal: spacing.screenEdge,
    paddingTop: spacing.x16,
    paddingBottom: spacing.x8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  name: {
    ...typography.small,
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    flexShrink: 1,
  },
  meta: {
    ...typography.small,
    color: colors.dim,
    marginLeft: 'auto',
    textAlign: 'right',
    flexShrink: 1,
  },
});
