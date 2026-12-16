import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useNav } from '../../app/routes.ts';
import type { EnvironmentRecord } from '../../core/environments.ts';
import { Empty, Icon, colors } from '../../ui';
import { isSelectable } from './rules.ts';
import { styles } from './styles.ts';
import { useMachineSummary } from './useMachineSummary.ts';

interface MachineRowProps {
  environment: EnvironmentRecord;
  onSelect: (id: string) => void;
}

const MachineRow = memo(function MachineRow({ environment, onSelect }: MachineRowProps) {
  const summary = useMachineSummary(environment.id);
  const selectable = isSelectable(summary.status);
  return (
    <Pressable
      style={({ pressed }) => [
        styles.listRow,
        !selectable ? styles.listRowDisabled : null,
        pressed && selectable ? styles.listRowPressed : null,
      ]}
      onPress={() => onSelect(environment.id)}
      disabled={!selectable}
      accessibilityRole="button"
      accessibilityLabel={`${environment.name}, ${summary.detail}`}
      accessibilityState={{ disabled: !selectable }}
    >
      <Icon name="laptop" color={colors.text} />
      <View style={styles.listBody}>
        <Text style={styles.listName} numberOfLines={1} ellipsizeMode="tail">
          {environment.name}
        </Text>
        <Text style={styles.listDetail} numberOfLines={1} ellipsizeMode="tail">
          {summary.detail}
        </Text>
      </View>
      {selectable ? <Icon name="ch" size={16} color={colors.dim} /> : null}
    </Pressable>
  );
});

export interface MachinePickerProps {
  environments: EnvironmentRecord[];
  selected: EnvironmentRecord | null;
  onSelect: (id: string) => void;
  onChange: () => void;
}

export function MachinePicker({
  environments,
  selected,
  onSelect,
  onChange,
}: MachinePickerProps) {
  const nav = useNav();

  if (selected) {
    return (
      <>
        <Text style={styles.labelFirst}>Machine</Text>
        <Pressable
          style={({ pressed }) => [
            styles.listRow,
            styles.listRowSelected,
            pressed ? styles.listRowPressed : null,
          ]}
          onPress={onChange}
          accessibilityRole="button"
          accessibilityLabel={`Change machine, currently ${selected.name}`}
        >
          <Icon name="laptop" color={colors.text} />
          <Text
            style={[styles.listName, { flex: 1, minWidth: 0 }]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {selected.name}
          </Text>
          <Text style={styles.changeLabel}>Change</Text>
        </Pressable>
      </>
    );
  }

  return (
    <>
      <Text style={styles.labelFirst}>Choose a machine</Text>
      {environments.length === 0 ? (
        <Empty
          icon="laptop"
          title="No machines paired"
          message="Pair a machine to start an agent from your phone."
          actionLabel="Open machines"
          onAction={() => nav.machines()}
          style={{ paddingHorizontal: 0 }}
        />
      ) : (
        environments.map((environment) => (
          <MachineRow key={environment.id} environment={environment} onSelect={onSelect} />
        ))
      )}
    </>
  );
}
