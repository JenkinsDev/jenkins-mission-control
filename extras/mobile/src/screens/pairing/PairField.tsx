import { TextInput, View } from 'react-native';
import type { KeyboardTypeOptions } from 'react-native';

import { rd } from '../../ui';
import { FormLabel, formStyles } from '../plus/formParts';

export interface PairFieldProps {
  label: string;
  value: string;
  onChangeText(text: string): void;
  placeholder?: string;
  editable?: boolean;
  keyboardType?: KeyboardTypeOptions;
}

// The + sheet's input, with capitals and autocorrect off for addresses and codes.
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
      <FormLabel>{label}</FormLabel>
      <TextInput
        style={[formStyles.input, editable ? null : formStyles.disabled]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={rd.faint}
        editable={editable}
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        keyboardType={keyboardType}
        selectionColor={rd.text}
      />
    </View>
  );
}
