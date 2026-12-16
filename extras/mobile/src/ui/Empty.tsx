import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { colors, spacing, typography } from './theme';

export interface EmptyProps {
  title: string;
  message?: string;
  icon?: IconName;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function Empty({ title, message, icon, actionLabel, onAction, style }: EmptyProps) {
  return (
    <View style={[styles.container, style]}>
      {icon ? <Icon name={icon} size={28} color={colors.dim} /> : null}
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} variant="plain" onPress={onAction} style={styles.button} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    padding: spacing.x24,
    gap: spacing.x8,
  },
  title: {
    ...typography.label,
    color: colors.text,
    textAlign: 'center',
  },
  message: {
    ...typography.small,
    color: colors.muted,
    textAlign: 'center',
  },
  button: {
    marginTop: spacing.x4,
  },
});
