import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Icon, Sheet, colors, fontFamilies, radii, spacing, typography } from '../../ui/index';

export interface ChoiceOption {
  value: string;
  label: string;
  detail?: string;
  danger?: boolean;
}

export interface ChoiceSheetProps {
  title: string;
  note?: string;
  options: readonly ChoiceOption[];
  value: string | null;
  onPick: (value: string) => void;
  onClose: () => void;
  busy?: boolean;
  error?: string | null;
  cancelLabel?: string;
}

export function ChoiceSheet({
  title,
  note,
  options,
  value,
  onPick,
  onClose,
  busy = false,
  error,
  cancelLabel,
}: ChoiceSheetProps) {
  return (
    <Sheet title={title} onClose={onClose}>
      {note ? <Text style={styles.note}>{note}</Text> : null}
      <View style={styles.panel}>
        {options.map((option, index) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              style={({ pressed }) => [
                styles.row,
                index > 0 ? styles.divider : null,
                pressed && !busy ? styles.pressed : null,
                busy ? styles.disabled : null,
              ]}
              onPress={() => onPick(option.value)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled: busy }}
            >
              <View style={styles.body}>
                <Text style={[styles.label, option.danger ? styles.danger : null]}>
                  {option.label}
                </Text>
                {option.detail ? <Text style={styles.detail}>{option.detail}</Text> : null}
              </View>
              {selected ? <Icon name="check" size={18} color={colors.accent} /> : null}
            </Pressable>
          );
        })}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {cancelLabel ? (
        <Button label={cancelLabel} onPress={onClose} disabled={busy} style={styles.cancel} />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  note: {
    ...typography.body,
    color: colors.muted,
    marginBottom: spacing.x12,
  },
  panel: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    borderRadius: radii.panel,
    overflow: 'hidden',
    marginBottom: spacing.x12,
  },
  row: {
    minHeight: 48,
    paddingHorizontal: spacing.panelPadding,
    paddingVertical: spacing.x12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  pressed: {
    backgroundColor: colors.raised,
  },
  disabled: {
    opacity: 0.5,
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },
  danger: {
    color: colors.blocked,
  },
  detail: {
    ...typography.small,
    color: colors.dim,
    marginTop: 2,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
    marginBottom: spacing.x12,
  },
  cancel: {
    marginBottom: spacing.x12,
  },
});
