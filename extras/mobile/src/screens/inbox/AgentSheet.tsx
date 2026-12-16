import { StyleSheet, Text, View } from 'react-native';

import { Button, Sheet, colors, radii, spacing, typography } from '../../ui';
import { connectionNotice, type ActionTarget } from './model.ts';

export interface AgentSheetProps {
  target: ActionTarget;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onOpen: () => void;
  onStop: () => void;
  onCloseAgent: () => void;
  onRetry: () => void;
}

export function AgentSheet({
  target,
  busy,
  error,
  onClose,
  onOpen,
  onStop,
  onCloseAgent,
  onRetry,
}: AgentSheetProps) {
  const notice = connectionNotice(target.environmentName, target.connection);
  return (
    <Sheet title={target.name} onClose={onClose}>
      {target.subtitle ? (
        <Text style={styles.subtitle} numberOfLines={3}>
          {target.subtitle}
        </Text>
      ) : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {error ? (
        <View style={styles.error} accessibilityLiveRegion="polite">
          <Text style={styles.errorText}>{error}</Text>
          <Button
            label="Try again"
            variant="plain"
            onPress={onRetry}
            disabled={busy}
            style={styles.retry}
          />
        </View>
      ) : null}
      <View style={styles.actions}>
        <Button label="Open" variant="primary" onPress={onOpen} disabled={busy} />
        <Button
          label="Stop this turn"
          variant="plain"
          onPress={onStop}
          disabled={busy || !target.canStop}
        />
        <Button
          label="Close"
          variant="plain"
          onPress={onCloseAgent}
          disabled={busy || !target.online}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    ...typography.small,
    color: colors.muted,
    marginBottom: spacing.x12,
  },
  notice: {
    ...typography.small,
    color: colors.dim,
    marginBottom: spacing.x12,
  },
  error: {
    backgroundColor: colors.tagUrgentBackground,
    borderWidth: 1,
    borderColor: 'rgba(251,113,133,0.35)',
    borderRadius: radii.chip,
    padding: spacing.x12,
    marginBottom: spacing.x12,
    gap: spacing.x8,
  },
  errorText: {
    ...typography.small,
    color: colors.urgent,
  },
  retry: {
    alignSelf: 'flex-start',
  },
  actions: {
    gap: spacing.x8,
    marginTop: spacing.x4,
  },
});
