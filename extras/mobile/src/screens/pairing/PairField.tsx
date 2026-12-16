import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { KeyboardTypeOptions } from 'react-native';

import { colors, minTouch, radii, spacing, typography } from '../../ui';

export interface PairFieldProps {
  label: string;
  value: string;
  onChangeText(text: string): void;
  placeholder?: string;
  editable?: boolean;
  keyboardType?: KeyboardTypeOptions;
}

// Field in src/ui has no autoCapitalize or autoCorrect; addresses and codes need both off.
export function PairField({
  label,
  value,
  onChangeText,
  placeholder,
  editable = true,
  keyboardType = 'default',
}: PairFieldProps) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, editable ? null : styles.disabled]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.dim}
        editable={editable}
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        keyboardType={keyboardType}
        selectionColor={colors.accent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    ...typography.small,
    color: colors.muted,
    marginTop: spacing.x16,
    marginBottom: 7,
  },
  input: {
    ...typography.body,
    backgroundColor: colors.terminal,
    borderRadius: radii.field,
    paddingHorizontal: 14,
    color: colors.text,
    minHeight: minTouch,
    paddingVertical: 11,
  },
  disabled: {
    opacity: 0.5,
  },
});
