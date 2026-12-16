import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View, ScrollView } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useNav } from '../../app/routes';
import {
  Chips,
  Confirm,
  Empty,
  IconButton,
  Screen,
  Segments,
  TitleBar,
  colors,
  spacing,
  type ChipItem,
  type SegmentOption,
  usePageInsets,
} from '../../ui/index';
import { ArchivedSheet } from './ArchivedSheet';
import { ChoiceSheet } from './ChoiceSheet';
import { ColumnsSheet } from './ColumnsSheet';
import { DependenciesView } from './DependenciesView';
import { Lanes, type Lane } from './Lanes';
import { cardModel, cardDeleteNote, prioritySections, projectDeleteNote } from './model';
import { NameSheet } from './NameSheet';
import { NewCardSheet } from './NewCardSheet';
import { ProjectSheet } from './ProjectSheet';
import { useSlide } from './slide';
import {
  ErrorBanner,
  LoadError,
  LoadingBoard,
  OfflineBanner,
  OfflineState,
  RetryBanner,
} from './states';
import type { BoardColumn, CardSummary } from './types';
import { useBoardData } from './useBoardData';
import { useNow } from './useNow';

type ViewMode = 'board' | 'priority' | 'dependencies';
type SheetName =
  | 'projects'
  | 'project-actions'
  | 'project-rename'
  | 'project-folder'
  | 'columns'
  | 'column-actions'
  | 'column-rename'
  | 'column-new'
  | 'column-delete-target'
  | 'archived'
  | 'new-card'
  | 'move'
  | null;

type ConfirmState =
  | { kind: 'project-delete'; projectId: string; projectName: string; cards: number; keepSheet: boolean }
  | { kind: 'column-delete'; columnId: number; columnName: string }
  | { kind: 'card-delete'; card: CardSummary; keepSheet: boolean }
  | null;

const VIEW_OPTIONS: readonly SegmentOption[] = [
  { value: 'board', label: 'Board' },
  { value: 'priority', label: 'Priority' },
  { value: 'dependencies', label: 'Dependencies' },
];

const viewIndex = (view: ViewMode) => VIEW_OPTIONS.findIndex((option) => option.value === view);

export function KanbanScreen() {
  const nav = useNav();
  const now = useNow();
  const data = useBoardData();
  const {
    board,
    projects,
    archivedProjects,
    selectedProjectId,
    busy,
    terminals,
    online,
    needsPairing,
    envName,
    seenAt,
    snapshotAvailable,
    requestOffline,
    loadError,
    loading,
    envId,
    machines,
  } = data;

  const [view, setView] = useState<ViewMode>('board');
  const [selectedColumnId, setSelectedColumnId] = useState<number | null>(null);
  const [selectedRank, setSelectedRank] = useState<number | null>(null);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [projectTargetId, setProjectTargetId] = useState<string | null>(null);
  const [columnTargetId, setColumnTargetId] = useState<number | null>(null);
  const [movingCard, setMovingCard] = useState<CardSummary | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);

  const projectTarget =
    [...projects, ...archivedProjects].find((project) => project.id === projectTargetId) ?? null;
  const columnTarget = board?.columns.find((column) => column.id === columnTargetId) ?? null;
  const movingColumnId =
    movingCard && board
      ? (board.columns.find((column) => column.cards.some((card) => card.id === movingCard.id))?.id ??
        movingCard.column_id)
      : null;

  useEffect(() => {
    if (!board) {
      setSelectedColumnId(null);
      return;
    }
    setSelectedColumnId((previous) =>
      previous !== null && board.columns.some((column) => column.id === previous)
        ? previous
        : (board.columns[0]?.id ?? null),
    );
  }, [board]);

  const model = useMemo(() => (board ? cardModel(board) : null), [board]);
  const effectiveColumnId =
    board && selectedColumnId !== null && board.columns.some((column) => column.id === selectedColumnId)
      ? selectedColumnId
      : (board?.columns[0]?.id ?? null);
  const lanes = useMemo<Lane[]>(() => {
    if (!board || !model) return [];
    if (view === 'board') {
      return board.columns.map((column) => ({
        key: String(column.id),
        label: column.name,
        cards: column.cards,
      }));
    }
    return prioritySections(model).map((section) => ({
      key: String(section.rank),
      label: section.label,
      cards: section.cards,
    }));
  }, [board, model, view]);
  const laneKey = String(view === 'board' ? effectiveColumnId : selectedRank);
  const laneIndex = Math.max(0, lanes.findIndex((lane) => lane.key === laneKey));
  const onLane = (index: number) => {
    const lane = lanes[index];
    if (!lane) return;
    if (view === 'board') setSelectedColumnId(Number(lane.key));
    else setSelectedRank(Number(lane.key));
  };
  const chips: ChipItem[] = lanes.map((lane) => ({
    value: lane.key,
    label: lane.label,
    count: lane.cards.length,
  }));

  // The header floats over the views. The columns push it up as they scroll.
  const safe = useSafeAreaInsets();
  const [headerHeight, setHeaderHeight] = useState(0);
  const [chipsHeight, setChipsHeight] = useState(0);
  const hidden = useSharedValue(0);
  const headerStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -hidden.value }] }));
  const slide = useSlide(view);
  const changeView = (next: ViewMode) => {
    if (next === view) return;
    slide.leave(viewIndex(next) > viewIndex(view) ? 1 : -1);
    hidden.value = withTiming(0, { duration: 200 });
    setView(next);
  };
  const title =
    board?.project.name ??
    projects.find((project) => project.id === selectedProjectId)?.name ??
    'Kanban';

  const clearSheetState = useCallback(() => {
    setSheet(null);
    setSheetError(null);
    setProjectTargetId(null);
    setColumnTargetId(null);
    setMovingCard(null);
  }, []);

  const closeSheet = useCallback(() => {
    if (busy) return;
    clearSheetState();
  }, [busy, clearSheetState]);

  const openSheet = useCallback(
    (name: SheetName) => {
      setSheetError(null);
      setActionError(null);
      setSheet(name);
    },
    [],
  );

  const openCard = useCallback(
    (card: CardSummary) => {
      nav.card({ card: card.id });
    },
    [nav],
  );

  const onSelectProject = useCallback(
    (id: string) => {
      setSheet(null);
      setSheetError(null);
      setActionError(null);
      if (id === selectedProjectId) return;
      data.selectProject(id);
    },
    [data, selectedProjectId],
  );

  const onCreateProject = useCallback(
    (name: string) => {
      setSheetError(null);
      void data.createProject(name).then((error) => {
        if (error) setSheetError(error);
        else {
          setActionError(null);
          setSheet(null);
        }
      });
    },
    [data],
  );

  const onCreateCard = useCallback(
    (cardTitle: string, columnId: number) => {
      setSheetError(null);
      void data.createCard(cardTitle, columnId).then((error) => {
        if (error) setSheetError(error);
        else {
          setActionError(null);
          setSheet(null);
        }
      });
    },
    [data],
  );

  const onMoveCard = useCallback(
    (card: CardSummary, columnId: number) => {
      setSheetError(null);
      void data.moveCard(card, columnId).then((error) => {
        if (error) setSheetError(error);
        else {
          setActionError(null);
          setSheet(null);
          setMovingCard(null);
        }
      });
    },
    [data],
  );

  const openMoveCard = useCallback(
    (card: CardSummary) => {
      if (!online) return;
      setMovingCard(card);
      openSheet('move');
    },
    [online, openSheet],
  );

  const openColumnsFrom = useCallback(
    (columnId?: number) => {
      if (!online || !board) return;
      if (columnId !== undefined) {
        setColumnTargetId(columnId);
        setSheet('column-actions');
        setSheetError(null);
        setActionError(null);
      } else {
        openSheet('columns');
      }
    },
    [board, online, openSheet],
  );

  const onPickColumnAction = useCallback(
    (value: string) => {
      if (!board || !columnTarget) return;
      const index = board.columns.findIndex((column) => column.id === columnTarget.id);
      setSheetError(null);
      if (value === 'rename') {
        setSheet('column-rename');
        return;
      }
      if (value === 'delete') {
        const hasCards =
          columnTarget.cards.length > 0 ||
          (board.archived ?? []).some((card) => card.column_id === columnTarget.id);
        if (hasCards) setSheet('column-delete-target');
        else
          setConfirm({
            kind: 'column-delete',
            columnId: columnTarget.id,
            columnName: columnTarget.name,
          });
        return;
      }
      if (value === 'left') {
        void data.moveColumn(columnTarget.id, index - 1).then((error) => {
          if (error) setSheetError(error);
          else {
            setActionError(null);
            setSheet(null);
          }
        });
        return;
      }
      if (value === 'right') {
        void data.moveColumn(columnTarget.id, index + 1).then((error) => {
          if (error) setSheetError(error);
          else {
            setActionError(null);
            setSheet(null);
          }
        });
        return;
      }
      if (value === 'done') {
        void data.setColumnDone(columnTarget.id, !columnTarget.done).then((error) => {
          if (error) setSheetError(error);
          else {
            setActionError(null);
            setSheet(null);
          }
        });
      }
    },
    [board, columnTarget, data],
  );

  const onPickProjectAction = useCallback(
    (value: string) => {
      if (!projectTarget) return;
      setSheetError(null);
      if (value === 'rename') {
        setSheet('project-rename');
        return;
      }
      if (value === 'folder') {
        setSheet('project-folder');
        return;
      }
      if (value === 'delete') {
        setConfirm({
          kind: 'project-delete',
          projectId: projectTarget.id,
          projectName: projectTarget.name,
          cards: projectTarget.cards,
          keepSheet: false,
        });
        return;
      }
      if (value === 'archive') {
        void data.archiveProject(projectTarget.id).then((error) => {
          if (error) setSheetError(error);
          else {
            setActionError(null);
            clearSheetState();
          }
        });
      }
    },
    [clearSheetState, data, projectTarget],
  );

  const onConfirm = useCallback(() => {
    if (!confirm) return;
    const current = confirm;
    setConfirm(null);
    if (current.kind === 'project-delete') {
      void data.deleteProject(current.projectId).then((error) => {
        if (error) {
          setSheetError(null);
          setSheet(null);
          setActionError(error);
        } else {
          setActionError(null);
          if (current.keepSheet) {
            setSheet('archived');
            setSheetError(null);
          } else clearSheetState();
        }
      });
      return;
    }
    if (current.kind === 'column-delete') {
      void data.deleteColumn(current.columnId).then((error) => {
        if (error) {
          setSheet(null);
          setActionError(error);
        } else {
          setActionError(null);
          clearSheetState();
        }
      });
      return;
    }
    void data.deleteCard(current.card.id).then((error) => {
      if (error) {
        if (current.keepSheet) {
          setSheet('archived');
          setSheetError(error);
        } else {
          setSheet(null);
          setActionError(error);
        }
      } else {
        setActionError(null);
        setSheetError(null);
        if (current.keepSheet) setSheet('archived');
        else clearSheetState();
      }
    });
  }, [clearSheetState, confirm, data]);

  const columnTargetIndex =
    board && columnTarget
      ? board.columns.findIndex((column) => column.id === columnTarget.id)
      : -1;

  const archivedCount = (board?.archived?.length ?? 0) + archivedProjects.length;
  const sheetBusy = busy;
  const insets = usePageInsets();

  const titleBar = (
    <>
        <TitleBar
          title={title}
          actions={
            <>
              <IconButton
                icon="D"
                label="Projects"
                color={online ? colors.white : colors.dim}
                onPress={() => openSheet('projects')}
                disabled={!online}
              />
              <IconButton
                icon="plus"
                label="New card"
                color={online ? colors.white : colors.dim}
                onPress={() => {
                  if (!online || !board || board.columns.length === 0) return;
                  openSheet('new-card');
                }}
                disabled={!online || !board || board.columns.length === 0}
              />
            </>
          }
        />
        {actionError ? <ErrorBanner message={actionError} /> : null}
    </>
  );

  const connecting = !envId && machines.some((machine) => machine.status === 'connecting');
  const waiting =
    !board && !loadError && (connecting || (Boolean(envId) && online && (loading || projects.length > 0)));
  const ownsHeader = Boolean(board && model) || waiting;
  let body: ReactNode;
  if (ownsHeader) {
    const showChips = view !== 'dependencies' && lanes.length > 0;
    body = (
      <View style={styles.root}>
        {headerHeight > 0 && !(board && model) ? (
          <View style={{ paddingTop: headerHeight }}>
            <LoadingBoard />
          </View>
        ) : headerHeight > 0 && board && model ? (
          <Animated.View style={[styles.root, slide.style]}>
            {view === 'dependencies' ? (
              <DependenciesView
                key={board.project.id}
                top={headerHeight}
                model={model}
                canEdit={online}
                onOpenCard={openCard}
              />
            ) : (
              <Lanes
                key={`${view}:${board.project.id}`}
                lanes={lanes}
                index={laneIndex}
                onIndex={onLane}
                top={headerHeight + (showChips ? chipsHeight : 0)}
                hidden={hidden}
                hideBy={headerHeight + (showChips ? chipsHeight : 0) - safe.top}
                model={model}
                showColumn={view === 'priority'}
                emptyText={view === 'board' ? 'No columns' : 'No cards'}
                terminals={terminals}
                canEdit={online}
                onOpenCard={openCard}
                onMoveCard={openMoveCard}
              />
            )}
          </Animated.View>
        ) : null}
        <Animated.View style={[styles.header, headerStyle]} pointerEvents="box-none">
          <View
            style={{ paddingTop: safe.top }}
            onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}
            pointerEvents="box-none"
          >
            {titleBar}
            {board && (!snapshotAvailable || needsPairing) ? (
              <OfflineBanner
                name={envName}
                needsPairing={needsPairing}
                seenAt={seenAt}
                now={now}
                onPair={() => nav.pair()}
              />
            ) : null}
            {requestOffline && snapshotAvailable ? (
              <RetryBanner message="The kanban server didn't answer." onRetry={data.retry} />
            ) : null}
            {loadError ? <RetryBanner message={loadError} onRetry={data.retry} /> : null}
            <Segments
              options={VIEW_OPTIONS}
              value={view}
              onChange={(value) => changeView(value as ViewMode)}
              style={styles.segments}
            />
          </View>
          {showChips ? (
            <View onLayout={(event) => setChipsHeight(event.nativeEvent.layout.height)}>
              <Chips
                key={view}
                items={chips}
                value={lanes[laneIndex]?.key ?? ''}
                onChange={(value) => onLane(lanes.findIndex((lane) => lane.key === value))}
                onLongPress={view === 'board' ? (value) => openColumnsFrom(Number(value)) : undefined}
              />
            </View>
          ) : null}
        </Animated.View>
      </View>
    );
  } else if (loadError) {
    body = (
      <LoadError
        title="Couldn't load the board"
        message={loadError}
        onRetry={data.retry}
      />
    );
  } else if (envId && !online) {
    body =
      snapshotAvailable && requestOffline ? (
        <View style={styles.center}>
          <Empty
            icon="board"
            title="Couldn't load the board"
            message="The kanban server didn't answer."
            actionLabel="Try again"
            onAction={data.retry}
          />
        </View>
      ) : (
        <OfflineState
          name={envName}
          needsPairing={needsPairing}
          seenAt={seenAt}
          now={now}
          onPair={() => nav.pair()}
        />
      );
  } else if (!envId && machines.length === 0) {
    body = (
      <View style={styles.center}>
        <Empty
          icon="board"
          title="No machines yet"
          message="Pair a machine to see its Kanban board."
          actionLabel="Pair a machine"
          onAction={() => nav.pair()}
        />
      </View>
    );
  } else if (!envId && machines.length > 0 && machines.every((machine) => machine.status !== 'online')) {
    const pairing = machines.find((machine) => machine.status === 'unauthorised');
    body = pairing ? (
      <OfflineState
        name={pairing.name}
        needsPairing
        seenAt={null}
        now={now}
        onPair={() => nav.pair()}
      />
    ) : (
      <OfflineState
        name={envName}
        needsPairing={false}
        seenAt={seenAt}
        now={now}
        onPair={() => nav.pair()}
      />
    );
  } else if (!envId) {
    body = (
      <View style={styles.center}>
        <Empty
          icon="board"
          title="Kanban isn't available"
          message="No paired machine is reporting a kanban board. Check that the kanban server is running on the machine that keeps it."
          actionLabel="Try again"
          onAction={data.retry}
        />
      </View>
    );
  } else {
    body = (
      <View style={styles.center}>
        <Empty
          title="No projects yet"
          message="Create a project to start a board."
          actionLabel="New project"
          onAction={() => {
            if (!online) return;
            openSheet('projects');
          }}
        />
      </View>
    );
  }

  return (
    <Screen>
      <View style={styles.root}>
        {ownsHeader ? (
          body
        ) : (
          <ScrollView contentContainerStyle={[styles.grow, insets]}>
            {titleBar}
            {body}
          </ScrollView>
        )}
        {sheet === 'projects' ? (
          <ProjectSheet
            projects={projects}
            selectedId={selectedProjectId}
            archivedCount={archivedCount}
            canColumns={Boolean(board)}
            onSelect={onSelectProject}
            onCreate={onCreateProject}
            onActions={(project) => {
              setSheetError(null);
              setProjectTargetId(project.id);
              setSheet('project-actions');
            }}
            onColumns={() => openSheet('columns')}
            onArchived={() => openSheet('archived')}
            onClose={closeSheet}
            busy={sheetBusy}
            error={sheetError}
          />
        ) : null}
        {sheet === 'project-actions' && projectTarget ? (
          <ChoiceSheet
            title={projectTarget.name}
            options={[
              { value: 'rename', label: 'Rename' },
              { value: 'folder', label: 'Set folder' },
              { value: 'archive', label: 'Archive' },
              { value: 'delete', label: 'Delete', danger: true },
            ]}
            value={null}
            onPick={onPickProjectAction}
            onClose={closeSheet}
            busy={sheetBusy}
            error={sheetError}
            cancelLabel="Cancel"
          />
        ) : null}
        {sheet === 'project-rename' && projectTarget ? (
          <NameSheet
            title="Rename project"
            label="Project name"
            initialValue={projectTarget.name}
            confirmLabel="Rename"
            onSubmit={(value) => {
              setSheetError(null);
              void data.renameProject(projectTarget.id, value).then((error) => {
                if (error) setSheetError(error);
                else {
                  setActionError(null);
                  clearSheetState();
                }
              });
            }}
            onClose={closeSheet}
            busy={sheetBusy}
            error={sheetError}
          />
        ) : null}
        {sheet === 'project-folder' && projectTarget ? (
          <NameSheet
            title="Set folder"
            label="Folder"
            initialValue={projectTarget.folder ?? ''}
            placeholder="/Users/you/Code/project"
            confirmLabel="Set folder"
            hint="Absolute path, starting with /."
            onSubmit={(value) => {
              if (!value.startsWith('/')) {
                setSheetError('Folder must start with /.');
                return;
              }
              setSheetError(null);
              void data.setProjectFolder(projectTarget.id, value).then((error) => {
                if (error) setSheetError(error);
                else {
                  setActionError(null);
                  clearSheetState();
                }
              });
            }}
            onClose={closeSheet}
            busy={sheetBusy}
            error={sheetError}
          />
        ) : null}
        {sheet === 'columns' && board ? (
          <ColumnsSheet
            columns={board.columns}
            onSelect={(column) => {
              setSheetError(null);
              setColumnTargetId(column.id);
              setSheet('column-actions');
            }}
            onAdd={() => {
              setSheetError(null);
              setSheet('column-new');
            }}
            onClose={closeSheet}
          />
        ) : null}
        {sheet === 'column-actions' && board && columnTarget ? (
          <ChoiceSheet
            title={columnTarget.name}
            options={[
              { value: 'rename', label: 'Rename' },
              ...(columnTargetIndex > 0 ? [{ value: 'left', label: 'Move left' }] : []),
              ...(columnTargetIndex < board.columns.length - 1
                ? [{ value: 'right', label: 'Move right' }]
                : []),
              {
                value: 'done',
                label: columnTarget.done ? "Don't count as done" : 'Count as done',
              },
              ...(board.columns.length > 1
                ? [{ value: 'delete', label: 'Delete', danger: true }]
                : []),
            ]}
            value={null}
            onPick={onPickColumnAction}
            onClose={closeSheet}
            busy={sheetBusy}
            error={sheetError}
            cancelLabel="Cancel"
          />
        ) : null}
        {sheet === 'column-rename' && columnTarget ? (
          <NameSheet
            title="Rename column"
            label="Column name"
            initialValue={columnTarget.name}
            confirmLabel="Rename"
            onSubmit={(value) => {
              setSheetError(null);
              void data.renameColumn(columnTarget.id, value).then((error) => {
                if (error) setSheetError(error);
                else {
                  setActionError(null);
                  clearSheetState();
                }
              });
            }}
            onClose={closeSheet}
            busy={sheetBusy}
            error={sheetError}
          />
        ) : null}
        {sheet === 'column-new' ? (
          <NameSheet
            title="New column"
            label="Column name"
            placeholder="Name"
            confirmLabel="Add column"
            onSubmit={(value) => {
              setSheetError(null);
              void data.createColumn(value).then((error) => {
                if (error) setSheetError(error);
                else {
                  setActionError(null);
                  clearSheetState();
                }
              });
            }}
            onClose={closeSheet}
            busy={sheetBusy}
            error={sheetError}
          />
        ) : null}
        {sheet === 'column-delete-target' && board && columnTarget ? (
          <ChoiceSheet
            title={`Delete ${columnTarget.name}?`}
            note="Its cards move to the column you pick."
            options={board.columns
              .filter((column) => column.id !== columnTarget.id)
              .map((column) => ({
                value: String(column.id),
                label: `Move cards to ${column.name}`,
                danger: true,
              }))}
            value={null}
            onPick={(value) => {
              setSheetError(null);
              void data.deleteColumn(columnTarget.id, Number(value)).then((error) => {
                if (error) setSheetError(error);
                else {
                  setActionError(null);
                  clearSheetState();
                }
              });
            }}
            onClose={closeSheet}
            busy={sheetBusy}
            error={sheetError}
            cancelLabel="Cancel"
          />
        ) : null}
        {sheet === 'archived' ? (
          <ArchivedSheet
            cards={board?.archived ?? []}
            projects={archivedProjects}
            busy={sheetBusy}
            error={sheetError}
            onOpenCard={(card) => {
              setSheet(null);
              setSheetError(null);
              openCard(card);
            }}
            onRestoreCard={(card) => {
              setSheetError(null);
              void data.restoreCard(card.id).then((error) => {
                if (error) setSheetError(error);
                else setActionError(null);
              });
            }}
            onDeleteCard={(card) =>
              setConfirm({ kind: 'card-delete', card, keepSheet: true })
            }
            onRestoreProject={(project) => {
              setSheetError(null);
              void data.restoreProject(project.id).then((error) => {
                if (error) setSheetError(error);
                else setActionError(null);
              });
            }}
            onDeleteProject={(project) =>
              setConfirm({
                kind: 'project-delete',
                projectId: project.id,
                projectName: project.name,
                cards: project.cards,
                keepSheet: true,
              })
            }
            onClose={closeSheet}
          />
        ) : null}
        {sheet === 'new-card' && board ? (
          <NewCardSheet
            columns={board.columns}
            initialColumnId={effectiveColumnId}
            onSubmit={onCreateCard}
            onClose={closeSheet}
            busy={sheetBusy}
            error={sheetError}
          />
        ) : null}
        {sheet === 'move' && movingCard && board ? (
          <ChoiceSheet
            title={`Move ${movingCard.id}`}
            options={board.columns.map((column) => ({
              value: String(column.id),
              label: column.name,
              detail: column.id === movingColumnId ? 'Current column' : undefined,
            }))}
            value={movingColumnId === null ? null : String(movingColumnId)}
            onPick={(value) => {
              const id = Number(value);
              if (id === movingColumnId) closeSheet();
              else onMoveCard(movingCard, id);
            }}
            onClose={closeSheet}
            busy={sheetBusy}
            error={sheetError}
          />
        ) : null}
        {confirm ? (
          <Confirm
            title={
              confirm.kind === 'project-delete'
                ? `Delete ${confirm.projectName}?`
                : confirm.kind === 'column-delete'
                  ? `Delete ${confirm.columnName}?`
                  : `Delete ${confirm.card.id}?`
            }
            message={
              confirm.kind === 'project-delete'
                ? projectDeleteNote(confirm.cards)
                : confirm.kind === 'column-delete'
                  ? "This can't be undone."
                  : cardDeleteNote()
            }
            confirmLabel="Delete"
            onConfirm={onConfirm}
            onCancel={() => setConfirm(null)}
          />
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  grow: {
    flexGrow: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x24,
  },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  segments: {
    marginHorizontal: spacing.screenEdge,
    marginBottom: spacing.x12,
  },
});
