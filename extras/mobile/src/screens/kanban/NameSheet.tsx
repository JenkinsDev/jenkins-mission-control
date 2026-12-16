import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Field, Sheet, colors, spacing, typography } from '../../ui/index';

export interface NameSheetProps {
  title: string;
  label: string;
  initialValue?: string;
  placeholder?: string;
  confirmLabel: string;
  onSubmit: (value: string) => void;
  onClose: () => void;
  busy: boolean;
  error: string | null;
  hint?: string;
}

export function NameSheet({
  title,
  label,
  initialValue = '',
  placeholder,
  confirmLabel,
  onSubmit,
  onClose,
  busy,
  error,
  hint,
}: NameSheetProps) {
  const [value, setValue] = useState(initialValue);

  return (
    <Sheet title={title} onClose={onClose}>
      <Field
        label={label}
        value={value}
        onChangeText={setValue}
        placeholder={placeholder}
        editable={!busy}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Button label="Cancel" onPress={onClose} disabled={busy} />
        <Button
          label={confirmLabel}
          variant="primary"
          onPress={() => onSubmit(value.trim())}
          disabled={busy || !value.trim()}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  hint: {
    ...typography.small,
    color: colors.dim,
    marginTop: spacing.x8,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
    marginTop: spacing.x12,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.x8,
    marginTop: spacing.x16,
    marginBottom: spacing.x12,
  },
});
