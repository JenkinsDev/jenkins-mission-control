import { Text, View } from 'react-native';

import { Button, Skeleton } from '../../ui';
import { timeAgo } from './rules.ts';
import { styles } from './styles.ts';
import { useNow } from './useNow.ts';

export function LoadingBlock() {
  return (
    <View>
      <Text style={styles.label}>Loading spaces and agents</Text>
      <View style={styles.skeletonGrid}>
        <Skeleton width={130} height={42} />
        <Skeleton width={150} height={42} />
        <Skeleton width={130} height={42} />
        <Skeleton width={150} height={42} />
      </View>
    </View>
  );
}

export interface OfflineNoticeProps {
  name: string;
  seenAt: number | null;
  hasState: boolean;
  onRetry: () => void;
}

export function OfflineNotice({ name, seenAt, hasState, onRetry }: OfflineNoticeProps) {
  const now = useNow();
  const ago = timeAgo(seenAt, now);
  const text = hasState
    ? `${name} is offline${ago ? `, last seen ${ago}` : ''}. Showing the last known spaces and agents.`
    : `Could not load spaces and agents from ${name}. It is offline${ago ? `, last seen ${ago}` : ''}.`;
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText}>{text}</Text>
      <Button
        label="Try again"
        variant="plain"
        onPress={onRetry}
        style={styles.noticeButton}
      />
    </View>
  );
}

export interface PairingNoticeProps {
  name: string;
  onPair: () => void;
}

export function PairingNotice({ name, onPair }: PairingNoticeProps) {
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText}>
        {`${name} needs pairing again. This device's token is no longer accepted.`}
      </Text>
      <Button label="Pair again" variant="plain" onPress={onPair} style={styles.noticeButton} />
    </View>
  );
}
