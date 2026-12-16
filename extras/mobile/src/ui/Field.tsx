import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, minTouch, radii, spacing, typography } from './theme';

export interface FieldProps {
  label: string;
  value?: string;
  onChangeText?: (text: string) => void;
  placeholder?: string;
  multiline?: boolean;
  editable?: boolean;
  /** A path, code or address: no autocorrect and no capitals. */
  literal?: boolean;
  maxHeight?: number;
  style?: StyleProp<ViewStyle>;
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  editable = true,
  literal = false,
  maxHeight = 200,
  style,
}: FieldProps) {
  return (
    <View style={style}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[
          styles.input,
          multiline ? [styles.multiline, { maxHeight }] : styles.single,
          editable ? null : styles.disabled,
        ]}
        value={value ?? ''}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.dim}
        multiline={multiline}
        scrollEnabled={multiline}
        editable={editable}
        autoCorrect={!literal}
        autoCapitalize={literal ? 'none' : 'sentences'}
        textAlignVertical={multiline ? 'top' : 'center'}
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
  },
  single: {
    minHeight: minTouch,
    paddingVertical: 11,
  },
  multiline: {
    minHeight: 92,
    paddingVertical: 13,
  },
  disabled: {
    opacity: 0.5,
  },
});
