import { memo, useCallback } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { Starter } from '../../core/protocol.ts';
import { ProgramIcon } from '../../ui';
import { findStarter, starterProgram } from './rules.ts';
import { styles } from './styles.ts';

interface StarterChipProps {
  id: string;
  name: string;
  program: string;
  selected: boolean;
  disabled: boolean;
  onSelect: (id: string) => void;
}

const StarterChip = memo(function StarterChip({
  id,
  name,
  program,
  selected,
  disabled,
  onSelect,
}: StarterChipProps) {
  const press = useCallback(() => onSelect(id), [id, onSelect]);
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
      <ProgramIcon program={program} size={20} />
      <Text style={styles.pickLabel} numberOfLines={1} ellipsizeMode="tail">
        {name}
      </Text>
    </Pressable>
  );
});

export interface AgentPickerProps {
  starters: readonly Starter[];
  selectedId: string | null;
  disabled: boolean;
  onSelect: (id: string) => void;
}

export function AgentPicker({ starters, selectedId, disabled, onSelect }: AgentPickerProps) {
  const selected = findStarter(starters, selectedId);
  return (
    <>
      <Text style={styles.label}>Agent</Text>
      {starters.length === 0 ? (
        <Text style={styles.hint}>No agents are available on this machine.</Text>
      ) : (
        <View style={styles.picks}>
          {starters.map((starter) => (
            <StarterChip
              key={starter.id}
              id={starter.id}
              name={starter.name}
              program={starterProgram(starter)}
              selected={selected?.id === starter.id}
              disabled={disabled}
              onSelect={onSelect}
            />
          ))}
        </View>
      )}
    </>
  );
}
