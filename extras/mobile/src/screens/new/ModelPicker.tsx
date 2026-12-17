import { memo, useCallback } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { Starter } from '../../core/protocol.ts';
import { modelChoices } from './rules.ts';
import { styles } from './styles.ts';

interface ModelChipProps {
  family: string;
  name: string;
  selected: boolean;
  disabled: boolean;
  onSelect: (family: string) => void;
}

const ModelChip = memo(function ModelChip({
  family,
  name,
  selected,
  disabled,
  onSelect,
}: ModelChipProps) {
  const press = useCallback(() => onSelect(family), [family, onSelect]);
  return (
    <Pressable
      style={({ pressed }) => [
        styles.pick,
        selected ? styles.pickSelected : null,
        disabled ? styles.pickDisabled : null,
        pressed && !disabled ? styles.pickPressed : null,
      ]}
      onPress={press}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected, disabled }}
    >
      <Text style={styles.pickLabel} numberOfLines={1} ellipsizeMode="tail">
        {name}
      </Text>
    </Pressable>
  );
});

export interface ModelPickerProps {
  starter: Starter | null;
  picks: Record<string, string>;
  disabled: boolean;
  onPick: (program: string, family: string) => void;
}

export function ModelPicker({ starter, picks, disabled, onPick }: ModelPickerProps) {
  const { program, list, picked } = modelChoices(starter, picks);
  if (list.length === 0) return null;
  return (
    <>
      <View style={styles.modelLabelRow}>
        <Text style={styles.modelLabel}>Model</Text>
        {picked ? <Text style={styles.modelId}>{picked.model}</Text> : null}
      </View>
      <View style={styles.picks}>
        {list.map((model) => (
          <ModelChip
            key={model.family}
            family={model.family}
            name={model.name}
            selected={picked?.family === model.family}
            disabled={disabled}
            onSelect={(family) => onPick(program, family)}
          />
        ))}
      </View>
    </>
  );
}
