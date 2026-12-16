import { useCallback, useEffect, useState } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';

import { useCore, useInbox } from '../../app/hooks.ts';
import { useNav } from '../../app/routes.ts';
import type { InboxCard, InboxSection } from '../../core/index.ts';
import {
  Chips,
  Confirm,
  Empty,
  IconButton,
  Panel,
  PanelTitle,
  Screen,
  Skeleton,
  TitleBar,
  colors,
  radii,
  spacing,
  usePageInsets,
} from '../../ui';
import { AgentCard } from './AgentCard.tsx';
import { AgentSheet } from './AgentSheet.tsx';
import { OfflineMachines } from './OfflineMachines.tsx';
import {
  cardCountsByEnvironment,
  closeNote,
  failureText,
  inboxTitle,
  isLoadingInbox,
  machineChips,
  offlineMachines,
  resolveTarget,
  toCardRow,
  visibleSections,
  type ActionTarget,
  type CardRowModel,
  type HelperRowModel,
  type InboxSelection,
} from './model.ts';
import { useNow } from './useNow.ts';

interface ListSection {
  key: string;
  title: string;
  tone: 'default' | 'blocked';
  data: InboxCard[];
}

type ActionKind = 'stop' | 'close';

interface FailedAction {
  kind: ActionKind;
  target: ActionTarget;
}

const keyExtractor = (card: InboxCard) => card.key;

function toListSection(section: InboxSection): ListSection {
  return {
    key: section.key,
    title: section.title,
    tone: section.key === 'blocked' ? 'blocked' : 'default',
    data: section.cards,
  };
}

export function InboxScreen() {
  const snapshot = useInbox();
  const nav = useNav();
  const core = useCore();
  const now = useNow();
  const insets = usePageInsets();

  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [selection, setSelection] = useState<InboxSelection | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<FailedAction | null>(null);

  const machines = snapshot.machines;
  const activeFilter =
    filter !== 'all' && machines.some((machine) => machine.id === filter) ? filter : 'all';
  const environmentFilter = activeFilter === 'all' ? null : activeFilter;

  const visible = visibleSections(snapshot.sections, environmentFilter);
  const listSections = visible.map(toListSection);
  const counts = cardCountsByEnvironment(snapshot.sections);
  const offline = offlineMachines(machines, environmentFilter);
  const chips = machineChips(snapshot.sections, machines);
  const loading = isLoadingInbox(snapshot);
  const title = inboxTitle(snapshot.sections);
  const selectedMachine =
    activeFilter === 'all'
      ? null
      : (machines.find((machine) => machine.id === activeFilter) ?? null);
  const target = selection ? resolveTarget(snapshot, selection) : null;
  const missingSelection = selection !== null && target === null;

  useEffect(() => {
    if (!missingSelection) return;
    setSelection(null);
    setConfirming(false);
    setBusy(false);
    setError(null);
    setFailed(null);
  }, [missingSelection]);

  const closeSheet = useCallback(() => {
    setSelection(null);
    setConfirming(false);
    setBusy(false);
    setError(null);
    setFailed(null);
  }, []);

  const openSheet = useCallback((cardKey: string, helperKey: string | null) => {
    setSelection({ cardKey, helperKey });
    setConfirming(false);
    setBusy(false);
    setError(null);
    setFailed(null);
  }, []);

  const handleOpenRow = useCallback(
    (row: CardRowModel) => {
      closeSheet();
      nav.agent({ environment: row.environment, terminal: row.address });
    },
    [closeSheet, nav],
  );

  const handleLongPressRow = useCallback(
    (row: CardRowModel) => openSheet(row.key, null),
    [openSheet],
  );

  const handleOpenHelper = useCallback(
    (helper: HelperRowModel) => {
      nav.agent({ environment: helper.environment, terminal: helper.address });
    },
    [nav],
  );

  const handleLongPressHelper = useCallback(
    (helper: HelperRowModel) => openSheet(helper.cardKey, helper.key),
    [openSheet],
  );

  const handleToggleHelpers = useCallback((key: string) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const runAction = useCallback(
    async (kind: ActionKind, actionTarget: ActionTarget) => {
      setBusy(true);
      setError(null);
      setFailed(null);
      try {
        const connection = core.connection(actionTarget.environment);
        if (!connection) throw new Error('Machine is not available');
        if (kind === 'stop') {
          await connection.request('agent.interrupt', { terminal: actionTarget.address });
        } else {
          await connection.request('agent.close', { terminal: actionTarget.address });
        }
        closeSheet();
      } catch (err) {
        const what =
          kind === 'stop' ? 'stop this turn' : `close the ${actionTarget.role}`;
        setBusy(false);
        setError(failureText(what, err));
        setFailed({ kind, target: actionTarget });
      }
    },
    [closeSheet, core],
  );

  const handleOpenSelected = () => {
    if (!target) return;
    const chosen = target;
    closeSheet();
    nav.agent({ environment: chosen.environment, terminal: chosen.address });
  };

  const handleStop = () => {
    if (target) void runAction('stop', target);
  };

  const handleConfirmClose = () => {
    setConfirming(false);
    if (target) void runAction('close', target);
  };

  const handleRetry = () => {
    if (failed) void runAction(failed.kind, failed.target);
  };

  const noMachines = machines.length === 0;
  const emptyTitle = noMachines
    ? 'No machines paired'
    : selectedMachine
      ? `No agents on ${selectedMachine.name}`
      : 'No agents running';
  const emptyMessage = noMachines
    ? 'Pair a machine to see its agents.'
    : 'Start one with New in the top right.';

  const header = (
    <>
        <TitleBar
          title={title}
          actions={
            <>
              <IconButton
                icon="laptop"
                label="Machines"
                onPress={() => nav.machines()}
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
        {machines.length >= 2 ? (
          <Chips items={chips} value={activeFilter} onChange={setFilter} />
        ) : null}
    </>
  );

  return (
    <View style={styles.root}>
      <Screen>
          <SectionList<InboxCard, ListSection>
            sections={loading ? [] : listSections}
            ListHeaderComponent={header}
            keyExtractor={keyExtractor}
            stickySectionHeadersEnabled={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={insets}
            renderSectionHeader={({ section }) => (
              <View style={styles.sectionHeader}>
                <PanelTitle
                  title={section.title}
                  count={section.data.length}
                  tone={section.tone}
                />
              </View>
            )}
            renderItem={({ item, index, section }) => {
              const row = toCardRow(item, now, expanded.has(item.key), machines.length > 1);
              const isLast = index === section.data.length - 1;
              return (
                <View
                  style={[
                    styles.rowWrap,
                    index > 0 ? styles.rowDivider : null,
                    isLast ? styles.rowWrapLast : null,
                  ]}
                >
                  <AgentCard
                    row={row}
                    onOpen={handleOpenRow}
                    onLongPress={handleLongPressRow}
                    onToggleHelpers={handleToggleHelpers}
                    onOpenHelper={handleOpenHelper}
                    onLongPressHelper={handleLongPressHelper}
                  />
                </View>
              );
            }}
            ListEmptyComponent={
              loading ? (
                <View>
                  {[0, 1, 2].map((index) => (
                    <Panel key={index}>
                      <View style={styles.loadingPanel}>
                        <Skeleton width="40%" height={16} />
                        <Skeleton height={44} />
                        <Skeleton height={44} />
                      </View>
                    </Panel>
                  ))}
                </View>
              ) : (
              <Empty
                icon={noMachines ? 'laptop' : 'inbox'}
                title={emptyTitle}
                message={emptyMessage}
                actionLabel={noMachines ? 'Machines' : undefined}
                onAction={noMachines ? () => nav.machines() : undefined}
                style={styles.empty}
              />
              )
            }
            ListFooterComponent={
              <OfflineMachines
                machines={offline}
                counts={counts}
                now={now}
                onPress={() => nav.machines()}
              />
            }
          />
      </Screen>
      {target ? (
        <AgentSheet
          target={target}
          busy={busy}
          error={error}
          onClose={closeSheet}
          onOpen={handleOpenSelected}
          onStop={handleStop}
          onCloseAgent={() => setConfirming(true)}
          onRetry={handleRetry}
        />
      ) : null}
      {target && confirming ? (
        <Confirm
          visible
          title={`Close ${target.name}?`}
          message={closeNote(target.helperCount, target.role)}
          confirmLabel={target.role === 'helper' ? 'Close helper' : 'Close agent'}
          cancelLabel="Cancel"
          onConfirm={handleConfirmClose}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loadingPanel: {
    padding: spacing.panelPadding,
    gap: spacing.x12,
  },
  sectionHeader: {
    marginHorizontal: spacing.screenEdge,
    backgroundColor: colors.panel,
    borderTopLeftRadius: radii.panel,
    borderTopRightRadius: radii.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    borderBottomWidth: 0,
  },
  rowWrap: {
    marginHorizontal: spacing.screenEdge,
    backgroundColor: colors.panel,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.panelBorder,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  rowWrapLast: {
    borderBottomWidth: 1,
    borderBottomColor: colors.panelBorder,
    borderBottomLeftRadius: radii.panel,
    borderBottomRightRadius: radii.panel,
    marginBottom: spacing.x12,
    overflow: 'hidden',
  },
  empty: {
    paddingTop: spacing.x24,
  },
});
