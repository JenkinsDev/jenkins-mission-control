import { StyleSheet, Text, View } from "react-native";

import type { ConnectionStatus } from "../../core/index.ts";
import { Button, Icon, colors, spacing, typography } from "../../ui";
import { formatLastSeen } from "./text";

export interface ConnectionBannerProps {
  status: ConnectionStatus;
  seenAt: number | null;
  onPair: () => void;
}

export function ConnectionBanner({ status, seenAt, onPair }: ConnectionBannerProps) {
  if (status === "online") return null;

  if (status === "unauthorised") {
    return (
      <View style={styles.banner}>
        <Text style={styles.pairText}>Needs pairing again</Text>
        <Button label="Pair again" variant="plain" onPress={onPair} style={styles.pairButton} />
      </View>
    );
  }

  if (status === "offline") {
    return (
      <View style={styles.banner}>
        <Icon name="clock" size={16} color={colors.warning} />
        <Text style={styles.offlineText} numberOfLines={2}>
          Offline · {formatLastSeen(seenAt, Date.now())}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.banner}>
      <Text style={styles.connectingText}>Connecting…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.x8,
    paddingHorizontal: spacing.x16,
    paddingVertical: 6,
    backgroundColor: colors.panel,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  offlineText: {
    ...typography.small,
    color: colors.warning,
    flex: 1,
    minWidth: 0,
  },
  connectingText: {
    ...typography.small,
    color: colors.dim,
  },
  pairText: {
    ...typography.smallMedium,
    color: colors.urgent,
    flex: 1,
    minWidth: 120,
  },
  pairButton: {
    paddingHorizontal: 12,
  },
});
