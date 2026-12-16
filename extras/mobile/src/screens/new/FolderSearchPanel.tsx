import { memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useCore } from '../../app/hooks.ts';
import type { FolderInfo, FoldersSearchResult } from '../../core/protocol.ts';
import { Button, Field, Icon, Skeleton, colors } from '../../ui';
import { createFolderSearch } from './search.ts';
import { styles } from './styles.ts';

interface FolderRowProps {
  folder: FolderInfo;
  onPick: (folder: FolderInfo) => void;
}

const FolderRow = memo(function FolderRow({ folder, onPick }: FolderRowProps) {
  const press = useCallback(() => onPick(folder), [onPick, folder]);
  return (
    <Pressable
      style={({ pressed }) => [styles.listRow, pressed ? styles.listRowPressed : null]}
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={`${folder.name}, ${folder.path}`}
    >
      <Icon name="folder" color={colors.text} />
      <View style={styles.listBody}>
        <Text style={styles.listName} numberOfLines={1} ellipsizeMode="tail">
          {folder.name}
        </Text>
        <Text style={styles.listDetail} numberOfLines={1} ellipsizeMode="middle">
          {folder.path}
        </Text>
      </View>
      <Icon name="ch" size={16} color={colors.dim} />
    </Pressable>
  );
});

export interface FolderSearchPanelProps {
  environmentId: string;
  disabled: boolean;
  onPick: (folder: FolderInfo) => void;
}

export function FolderSearchPanel({
  environmentId,
  disabled,
  onPick,
}: FolderSearchPanelProps) {
  const core = useCore();
  const controller = useMemo(
    () =>
      createFolderSearch({
        search: (query) => {
          const connection = core.connection(environmentId);
          if (!connection) return Promise.reject(new Error('The machine is not connected'));
          if (connection.getSnapshot().status !== 'online') {
            return Promise.reject(new Error('The machine is offline'));
          }
          return connection.request<FoldersSearchResult>('folders.search', { query });
        },
      }),
    [core, environmentId],
  );
  const [input, setInput] = useState('');

  useEffect(() => {
    setInput('');
    return () => controller.cancel();
  }, [controller]);

  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );

  const change = useCallback(
    (text: string) => {
      setInput(text);
      if (!disabled) controller.setQuery(text);
    },
    [controller, disabled],
  );

  const pick = useCallback(
    (folder: FolderInfo) => {
      if (!disabled) onPick(folder);
    },
    [disabled, onPick],
  );

  let content;
  if (disabled) {
    content = <Text style={styles.hint}>This machine is offline.</Text>;
  } else if (snapshot.status === 'idle') {
    content = <Text style={styles.hint}>Type a folder name or path.</Text>;
  } else if (snapshot.status === 'loading') {
    content = (
      <View style={styles.folderResults}>
        <Skeleton height={42} />
        <Skeleton height={42} />
      </View>
    );
  } else if (snapshot.status === 'error') {
    content = (
      <>
        <Text style={styles.error}>
          {`Could not search folders: ${snapshot.error ?? 'unknown error'}`}
        </Text>
        <Button
          label="Try again"
          variant="plain"
          onPress={() => controller.retry()}
          style={styles.retryButton}
        />
      </>
    );
  } else if (snapshot.folders.length === 0) {
    content = <Text style={styles.hint}>{`No folder matches "${snapshot.query}".`}</Text>;
  } else {
    content = (
      <View style={styles.folderResults}>
        {snapshot.folders.map((folder) => (
          <FolderRow key={folder.path} folder={folder} onPick={pick} />
        ))}
      </View>
    );
  }

  return (
    <View>
      <Field
        label="Folder"
        placeholder="Folder name or path"
        value={input}
        onChangeText={change}
        editable={!disabled}
        literal
      />
      {content}
    </View>
  );
}
