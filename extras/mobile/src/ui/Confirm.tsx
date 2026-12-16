import { useEffect } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { BackHandler, StyleSheet, Text, View } from 'react-native';

import { Button } from './Button';
import { useCountOverlay } from './page';
import { colors, radii, spacing, typography } from './theme';

export interface ConfirmProps {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  visible?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  style?: StyleProp<ViewStyle>;
}

export function Confirm({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  visible = true,
  onConfirm,
  onCancel,
  style,
}: ConfirmProps) {
  useCountOverlay(visible);
  useEffect(() => {
    if (!visible) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onCancel();
      return true;
    });
    return () => subscription.remove();
  }, [visible, onCancel]);

  if (!visible) return null;

  return (
    <View style={[styles.overlay, style]}>
      <View style={styles.card}>
        <Text style={styles.title}>{title}</Text>
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <View style={styles.actions}>
          <Button label={cancelLabel} variant="plain" onPress={onCancel} />
          <Button label={confirmLabel} variant="primary" onPress={onConfirm} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.x24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.sheet,
    borderWidth: 1,
    borderColor: colors.sheetBorder,
    borderRadius: radii.panel,
    padding: spacing.panelPadding,
  },
  title: {
    ...typography.sheetTitle,
  },
  message: {
    ...typography.body,
    color: colors.muted,
    marginTop: spacing.x8,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.x8,
    marginTop: spacing.x16,
  },
});
