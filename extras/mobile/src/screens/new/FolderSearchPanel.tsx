import { memo, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useCore } from '../../app/hooks.ts';
import type { FolderInfo, FoldersSearchResult } from '../../core/protocol.ts';
import { Icon, Skeleton } from '../../ui';
import { fontFamilies } from '../../ui/theme';
import { rd } from '../../ui/tokens';
import { FormLabel, FormText, formStyles } from '../plus/formParts';
import { createFolderSearch } from './search.ts';

// Find a folder in the + sheet's New agent form: a search field and rows like the sheet's .ch rows.

interface FolderRowProps {
  folder: FolderInfo;
  onPick: (folder: FolderInfo) => void;
}

const FolderRow = memo(function FolderRow({ folder, onPick }: FolderRowProps) {
  const press = useCallback(() => onPick(folder), [onPick, folder]);
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={`${folder.name}, ${folder.path}`}
    >
      <View style={styles.icon}>
        <Icon name="folder" size={20} color={rd.text} />
      </View>
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
          {folder.name}
        </Text>
        <Text style={styles.path} numberOfLines={1} ellipsizeMode="middle">
          {folder.path}
        </Text>
      </View>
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
    content = <FormText>This machine is offline.</FormText>;
  } else if (snapshot.status === 'idle') {
    content = <FormText>Type a folder name or path.</FormText>;
  } else if (snapshot.status === 'loading') {
    content = (
      <View>
        <Skeleton height={70} style={styles.skeleton} />
        <Skeleton height={70} style={styles.skeleton} />
      </View>
    );
  } else if (snapshot.status === 'error') {
    content = (
      <>
        <FormText tone="error">
          {`Could not search folders: ${snapshot.error ?? 'unknown error'}`}
        </FormText>
        <Pressable
          style={[formStyles.segButton, styles.retry]}
          onPress={() => controller.retry()}
          accessibilityRole="button"
          accessibilityLabel="Try again"
        >
          <Text style={formStyles.segText}>Try again</Text>
        </Pressable>
      </>
    );
  } else if (snapshot.folders.length === 0) {
    content = <FormText>{`No folder matches "${snapshot.query}".`}</FormText>;
  } else {
    content = (
      <View>
        {snapshot.folders.map((folder) => (
          <FolderRow key={folder.path} folder={folder} onPick={pick} />
        ))}
      </View>
    );
  }

  return (
    <View>
      <FormLabel>Folder</FormLabel>
      <TextInput
        style={[formStyles.input, disabled ? formStyles.disabled : null]}
        placeholder="Folder name or path"
        placeholderTextColor={rd.faint}
        value={input}
        onChangeText={change}
        editable={!disabled}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        accessibilityLabel="Folder"
      />
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  // The sheet's .ch row: 14 padding, 12 radius, 8 apart, a 42 dp icon box.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    width: '100%',
    padding: 14,
    marginTop: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  rowPressed: {
    opacity: 0.75,
  },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15.5,
    lineHeight: 21,
    color: rd.text,
  },
  path: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: rd.dim,
  },
  skeleton: {
    marginTop: 8,
    borderRadius: 12,
  },
  retry: {
    alignSelf: 'flex-start',
    marginTop: 10,
  },
});
