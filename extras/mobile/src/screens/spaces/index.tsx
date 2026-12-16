import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { useCore, useEnvironments } from '../../app/hooks';
import { useNav } from '../../app/routes';
import { Empty, Field, IconButton, Screen, TitleBar, colors, spacing, usePageInsets } from '../../ui';
import { MachineGroup } from './MachineGroup';
import { RenameSheet, type RenameTarget } from './RenameSheet';
import { SpaceMenuSheet } from './SpaceMenuSheet';
import type { SpaceModel, TabModel } from './model';
import { useNow } from './useNow';

interface MenuTarget {
  environment: string;
  space: SpaceModel;
}

export function SpacesScreen() {
  const environments = useEnvironments();
  const core = useCore();
  const nav = useNav();
  const now = useNow(30_000);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [menuTarget, setMenuTarget] = useState<MenuTarget | null>(null);
  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);

  const toggleSearch = useCallback(() => {
    if (searchOpen) {
      setSearchOpen(false);
      setQuery('');
    } else {
      setSearchOpen(true);
    }
  }, [searchOpen]);

  const openMenu = useCallback((environment: string, space: SpaceModel) => {
    setMenuTarget({ environment, space });
  }, []);

  const renameSpace = useCallback((environment: string, space: SpaceModel) => {
    setRenameTarget({
      kind: 'space',
      environment,
      id: space.id,
      name: space.name,
      context: space.folder || undefined,
    });
  }, []);

  const renameTab = useCallback(
    (environment: string, spaceId: string, spaceName: string, tab: TabModel) => {
      setRenameTarget({
        kind: 'tab',
        environment,
        id: tab.id,
        name: tab.name,
        context: spaceName,
      });
    },
    [],
  );

  const openAgent = useCallback(
    (environment: string, address: string) => {
      nav.agent({ environment, terminal: address });
    },
    [nav],
  );

  const submitRename = useCallback(
    async (name: string): Promise<void> => {
      if (!renameTarget) return;
      const connection = core.connection(renameTarget.environment);
      if (!connection) throw new Error('The machine is no longer paired.');
      const method = renameTarget.kind === 'space' ? 'space.rename' : 'tab.rename';
      await connection.request(method, { id: renameTarget.id, name });
    },
    [core, renameTarget],
  );

  const startNewInSpace = useCallback(() => {
    if (!menuTarget) return;
    const target = menuTarget;
    setMenuTarget(null);
    nav.newAgent({
      environment: target.environment,
      space: target.space.id,
      folder: target.space.folder,
    });
  }, [menuTarget, nav]);

  const startRenameFromMenu = useCallback(() => {
    if (!menuTarget) return;
    const target = menuTarget;
    setMenuTarget(null);
    setRenameTarget({
      kind: 'space',
      environment: target.environment,
      id: target.space.id,
      name: target.space.name,
      context: target.space.folder || undefined,
    });
  }, [menuTarget]);

  const renderItem = useCallback(
    ({ item }: { item: (typeof environments)[number] }) => (
      <MachineGroup
        machine={item}
        query={query}
        showName={environments.length > 1}
        now={now}
        onOpenMenu={openMenu}
        onRenameSpace={renameSpace}
        onRenameTab={renameTab}
        onOpenAgent={openAgent}
      />
    ),
    [environments.length, query, now, openMenu, renameSpace, renameTab, openAgent],
  );

  const insets = usePageInsets();
  const header = (
    <>
      <TitleBar
        title="Spaces"
        actions={
          <>
            <IconButton
              icon="search"
              label={searchOpen ? 'Close search' : 'Search spaces'}
              onPress={toggleSearch}
              color={colors.white}
            />
            <IconButton
              icon="plus"
              label="New agent"
              onPress={() => nav.newAgent()}
              color={colors.white}
            />
          </>
        }
      />
      {searchOpen ? (
        <View style={styles.search}>
          <Field
            label="Search spaces"
            value={query}
            onChangeText={setQuery}
            placeholder="Space, tab, agent or folder"
          />
        </View>
      ) : null}
    </>
  );

  return (
    <Screen>
      <FlatList
        data={environments}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        contentContainerStyle={insets}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Empty
            icon="spaces"
            title="No machines yet"
            message="Pair a machine to see its spaces."
            actionLabel="Pair a machine"
            onAction={() => nav.pair()}
            style={styles.empty}
          />
        }
      />
      {menuTarget ? (
        <SpaceMenuSheet
          spaceName={menuTarget.space.name}
          onClose={() => setMenuTarget(null)}
          onNew={startNewInSpace}
          onRename={startRenameFromMenu}
        />
      ) : null}
      {renameTarget ? (
        <RenameSheet
          key={`${renameTarget.kind}:${renameTarget.environment}:${renameTarget.id}`}
          target={renameTarget}
          onClose={() => setRenameTarget(null)}
          onSubmit={submitRename}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    paddingHorizontal: spacing.screenEdge,
    paddingBottom: spacing.x8,
  },
  empty: {
    paddingTop: 48,
  },
});
