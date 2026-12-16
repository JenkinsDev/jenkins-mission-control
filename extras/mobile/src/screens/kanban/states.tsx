import { StyleSheet, Text, View } from 'react-native';

import { Button, Empty, Panel, Skeleton, colors, radii, spacing, typography } from '../../ui/index';
import { lastSeen } from './format.ts';

export interface OfflineBannerProps {
  name: string;
  needsPairing: boolean;
  seenAt: number | null;
  now: number;
  onPair?: () => void;
}

export function OfflineBanner({ name, needsPairing, seenAt, now, onPair }: OfflineBannerProps) {
  return (
    <View style={styles.banner}>
      <Text style={styles.bannerText}>
        {needsPairing ? `${name} needs pairing again` : `${name} is offline · ${lastSeen(seenAt, now)}`}
      </Text>
      {needsPairing && onPair ? (
        <Button label="Pair again" onPress={onPair} style={styles.bannerButton} />
      ) : null}
    </View>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  return (
    <View style={styles.banner}>
      <Text style={[styles.bannerText, styles.errorText]}>{message}</Text>
    </View>
  );
}

export function RetryBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.banner}>
      <Text style={[styles.bannerText, styles.errorText]}>{message}</Text>
      <Button label="Try again" onPress={onRetry} style={styles.bannerButton} />
    </View>
  );
}

export interface OfflineStateProps {
  name: string;
  needsPairing: boolean;
  seenAt: number | null;
  now: number;
  onPair?: () => void;
}

export function OfflineState({ name, needsPairing, seenAt, now, onPair }: OfflineStateProps) {
  return (
    <View style={styles.center}>
      <Empty
        icon="desk"
        title={needsPairing ? `${name} needs pairing again` : `${name} is offline`}
        message={
          needsPairing
            ? 'This phone needs to pair with the machine again to open its board.'
            : lastSeen(seenAt, now)
        }
        actionLabel={needsPairing ? 'Pair again' : undefined}
        onAction={needsPairing ? onPair : undefined}
      />
    </View>
  );
}

export function LoadError({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.center}>
      <Empty title={title} message={message} actionLabel="Try again" onAction={onRetry} />
    </View>
  );
}

export function LoadingCard() {
  return (
    <View style={styles.loading}>
      <Panel style={styles.loadingPanel}>
        <View style={styles.loadingRow}>
          <Skeleton width="80%" height={22} />
          <Skeleton width={60} height={16} />
          <Skeleton width="100%" height={54} />
        </View>
      </Panel>
      <Panel style={styles.loadingPanel}>
        <View style={styles.loadingRow}>
          <Skeleton width={70} height={14} />
          <Skeleton width="90%" height={18} />
        </View>
      </Panel>
    </View>
  );
}

export function LoadingBoard() {
  return (
    <View style={styles.loading}>
      {[0, 1, 2].map((index) => (
        <Panel key={index} style={styles.loadingPanel}>
          <View style={styles.loadingRow}>
            <Skeleton width={70} height={12} />
            <Skeleton width="70%" height={18} />
            <Skeleton width="45%" height={12} />
          </View>
        </Panel>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
    marginHorizontal: spacing.screenEdge,
    marginBottom: spacing.x8,
    paddingHorizontal: spacing.x12,
    paddingVertical: spacing.x8,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    borderRadius: radii.row,
  },
  bannerText: {
    ...typography.small,
    flex: 1,
    minWidth: 0,
    color: colors.muted,
  },
  errorText: {
    color: colors.blocked,
  },
  bannerButton: {
    minHeight: 44,
    paddingHorizontal: spacing.x12,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x24,
  },
  loading: {
    paddingTop: spacing.x4,
  },
  loadingPanel: {
    padding: spacing.panelPadding,
  },
  loadingRow: {
    gap: spacing.x8,
  },
});
