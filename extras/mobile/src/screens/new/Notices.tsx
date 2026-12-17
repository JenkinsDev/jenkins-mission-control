import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Skeleton } from '../../ui';
import { fontFamilies } from '../../ui/theme';
import { rd } from '../../ui/tokens';
import { FormLabel, formStyles } from '../plus/formParts';
import { timeAgo } from './rules.ts';
import { useNow } from './useNow.ts';

// The New agent form's loading, offline and pairing states, in the + sheet's look.

export function LoadingBlock() {
  return (
    <View>
      <FormLabel>Loading spaces and agents</FormLabel>
      <View style={formStyles.seg}>
        <Skeleton width={130} height={36} style={styles.skeleton} />
        <Skeleton width={150} height={36} style={styles.skeleton} />
        <Skeleton width={130} height={36} style={styles.skeleton} />
        <Skeleton width={150} height={36} style={styles.skeleton} />
      </View>
    </View>
  );
}

function Notice({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText}>{text}</Text>
      <Pressable
        style={[formStyles.segButton, styles.noticeButton]}
        onPress={onAction}
        accessibilityRole="button"
        accessibilityLabel={action}
      >
        <Text style={formStyles.segText}>{action}</Text>
      </Pressable>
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
  return <Notice text={text} action="Try again" onAction={onRetry} />;
}

export interface PairingNoticeProps {
  name: string;
  onPair: () => void;
}

export function PairingNotice({ name, onPair }: PairingNoticeProps) {
  return (
    <Notice
      text={`${name} needs pairing again. This device's token is no longer accepted.`}
      action="Pair again"
      onAction={onPair}
    />
  );
}

const styles = StyleSheet.create({
  skeleton: {
    borderRadius: 9,
  },
  // Drawn like the sheet's .ch rows.
  notice: {
    marginTop: 14,
    padding: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  noticeText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: rd.dim,
  },
  noticeButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
  },
});
