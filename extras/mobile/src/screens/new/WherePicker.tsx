import { memo, useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { FolderInfo, Space } from '../../core/protocol.ts';
import { Icon, colors, resolveSpaceColor } from '../../ui';
import { FolderSearchPanel } from './FolderSearchPanel';
import type { WhereTarget } from './rules.ts';
import { styles } from './styles.ts';

interface SpaceChipProps {
  id: string;
  name: string;
  color: string | null | undefined;
  selected: boolean;
  disabled: boolean;
  onSelect: (id: string) => void;
}

const SpaceChip = memo(function SpaceChip({
  id,
  name,
  color,
  selected,
  disabled,
  onSelect,
}: SpaceChipProps) {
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
      <View style={[styles.dot, { backgroundColor: resolveSpaceColor(color) }]} />
      <Text style={styles.pickLabel} numberOfLines={1} ellipsizeMode="tail">
        {name}
      </Text>
    </Pressable>
  );
});

export interface WherePickerProps {
  environmentId: string;
  spaces: readonly Space[];
  target: WhereTarget | null;
  disabled: boolean;
  onTargetChange: (target: WhereTarget | null) => void;
}

export function WherePicker({
  environmentId,
  spaces,
  target,
  disabled,
  onTargetChange,
}: WherePickerProps) {
  const [folderMode, setFolderMode] = useState(false);

  useEffect(() => {
    setFolderMode(false);
  }, [environmentId]);

  const selectSpace = useCallback(
    (id: string) => {
      setFolderMode(false);
      onTargetChange({ kind: 'space', id });
    },
    [onTargetChange],
  );

  const openFolderSearch = useCallback(() => {
    if (disabled) return;
    setFolderMode(true);
    onTargetChange(null);
  }, [disabled, onTargetChange]);

  const pickFolder = useCallback(
    (folder: FolderInfo) => {
      setFolderMode(false);
      onTargetChange({ kind: 'folder', folder });
    },
    [onTargetChange],
  );

  const selectedFolder = target?.kind === 'folder' ? target.folder : null;

  return (
    <>
      <Text style={styles.label}>Where</Text>
      <View style={styles.picks}>
        {spaces.map((space) => (
          <SpaceChip
            key={space.id}
            id={space.id}
            name={space.name}
            color={space.color}
            selected={target?.kind === 'space' && target.id === space.id}
            disabled={disabled}
            onSelect={selectSpace}
          />
        ))}
        {selectedFolder && !folderMode ? (
          <Pressable
            style={({ pressed }) => [
              styles.pick,
              styles.pickSelected,
              disabled ? styles.pickDisabled : null,
              pressed && !disabled ? styles.pickPressed : null,
            ]}
            onPress={openFolderSearch}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`Folder ${selectedFolder.name}, change folder`}
            accessibilityState={{ selected: true, disabled }}
          >
            <Icon name="folder" size={16} color={colors.text} />
            <Text style={styles.pickLabel} numberOfLines={1} ellipsizeMode="tail">
              {selectedFolder.name}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          style={({ pressed }) => [
            styles.pick,
            folderMode ? styles.pickSelected : null,
            disabled ? styles.pickDisabled : null,
            pressed && !disabled ? styles.pickPressed : null,
          ]}
          onPress={openFolderSearch}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Find a folder"
          accessibilityState={{ selected: folderMode, disabled }}
        >
          <Icon name="folder" size={16} color={colors.text} />
          <Text style={styles.pickLabel} numberOfLines={1}>
            Find a folder
          </Text>
        </Pressable>
      </View>
      {spaces.length === 0 && !folderMode ? (
        <Text style={styles.hint}>No spaces are open on this machine.</Text>
      ) : null}
      {selectedFolder && !folderMode ? (
        <Text style={styles.folderPath} numberOfLines={1} ellipsizeMode="middle">
          {selectedFolder.path}
        </Text>
      ) : null}
      {folderMode ? (
        <FolderSearchPanel
          environmentId={environmentId}
          disabled={disabled}
          onPick={pickFolder}
        />
      ) : null}
    </>
  );
}
