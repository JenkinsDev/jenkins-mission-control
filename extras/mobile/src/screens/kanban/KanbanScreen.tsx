import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetPortal } from '../../ui/SheetHost';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useCallback, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useNav, type CardParams } from '../../app/routes';
import {
  Confirm,
  Empty,
  Icon,
  fontFamilies,
  rd,
} from '../../ui/index';
import type { CardAgent } from './agent.ts';
import { ArchivedSheet } from './ArchivedSheet';
import { columnColor } from './board.ts';
import { BoardMenu, MoreMenu } from './BoardMenu';
import { CardOverlay } from './CardOverlay';
import { ChoiceSheet } from './ChoiceSheet';
import { ColumnsSheet } from './ColumnsSheet';
import { boardFeatures, featuresOfCard, filterColumns, hasFeatures, needsLookCount } from './features.ts';
import { FeaturesSheet } from './FeaturesSheet';
import { cardModel, cardsByPriority, cardDeleteNote, projectDeleteNote } from './model';
import { NameSheet } from './NameSheet';
import { ProjectSheet } from './ProjectSheet';
import { SearchOverlay } from './SearchOverlay';
import { Lanes, type LaneColumn } from './Lanes';
import {
  ErrorBanner,
  LoadError,
  LoadingBoard,
  OfflineBanner,
  OfflineState,
  RetryBanner,
} from './states';
import type { CardSummary, Feature, ProjectWithCount } from './types';
import { useBoardData } from './useBoardData';
import { useNow } from './useNow';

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
  | 'features'
  | null;

type ConfirmState =
  | { kind: 'project-delete'; projectId: string; projectName: string; cards: number; keepSheet: boolean }
  | { kind: 'column-delete'; columnId: number; columnName: string }
  | { kind: 'card-delete'; card: CardSummary; keepSheet: boolean }
  | null;

function SearchGlyph({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={11} cy={11} r={6.5} stroke={rd.text} strokeWidth={2} />
      <Path d="M16 16l4 4" stroke={rd.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function ChevronGlyph() {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={rd.dim} strokeWidth={2}>
      <Path d="M6 9l6 6 6-6" />
    </Svg>
  );
}

export function KanbanScreen() {
  const nav = useNav();
  const now = useNow();
  const data = useBoardData();
  const {
    boards,
    lists,
    activeMachine,
    activeMachineId,
    boardMachineId,
    selectedProjectId,
    boardProjectId,
    inboxMachines: machines,
    envId,
    online,
    needsPairing,
    envName,
    seenAt,
    snapshotAvailable,
    terminals,
    projects,
    archivedProjects,
    board,
    loading,
    loadError,
    requestOffline,
    busy,
    retry,
    selectBoard,
    selectProject,
    createProject,
    moveCard,
    setPriority: setCardPriority,
    createColumn,
    renameColumn,
    moveColumn,
    setColumnDone,
    deleteColumn,
    renameProject,
    setProjectFolder,
    archiveProject,
    restoreProject,
    deleteProject,
    restoreCard,
    deleteCard,
    createFeature,
    setFeatureArchived,
    setCardFeatures,
  } = data;

  const [sheet, setSheet] = useState<SheetName>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [projectTargetId, setProjectTargetId] = useState<string | null>(null);
  const [columnTargetId, setColumnTargetId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [menu, setMenu] = useState<'boards' | 'actions' | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchOrigin, setSearchOrigin] = useState({ x: 0, y: 0 });
  const insets = useSafeAreaInsets();
  const [sheetCardId, setSheetCardId] = useState<string | null>(null);
  const searchBtnRef = useRef<ComponentRef<typeof Pressable>>(null);
  // The picked feature belongs to one machine's board, so switching boards shows all cards again.
  const [featureFilter, setFeatureFilter] = useState<{ board: string; slug: string } | null>(null);
  const [featureMenuCardId, setFeatureMenuCardId] = useState<string | null>(null);

  const model = useMemo(() => (board ? cardModel(board) : null), [board]);
  const columns = useMemo<LaneColumn[]>(() => {
    if (!board) return [];
    return board.columns.map((column, index) => ({
      id: column.id,
      name: column.name,
      done: column.done,
      color: columnColor(column, index),
      cards: cardsByPriority(column.cards),
    }));
  }, [board]);
  const cardTotal = columns.reduce((total, column) => total + column.cards.length, 0);

  const boardKey = board ? `${boardMachineId ?? activeMachineId ?? ''}:${board.project.id}` : '';
  const features = boardFeatures(board);
  const showFeatures = hasFeatures(board);
  const pickedFeature =
    featureFilter && featureFilter.board === boardKey
      ? (features.find((feature) => feature.slug === featureFilter.slug) ?? null)
      : null;
  const shownColumns = useMemo(() => filterColumns(columns, pickedFeature), [columns, pickedFeature]);
  const lookCount = needsLookCount(features);

  const pickFeature = useCallback(
    (slug: string | null) => {
      setFeatureMenuCardId(null);
      setFeatureFilter(slug ? { board: boardKey, slug } : null);
    },
    [boardKey],
  );

  const onCardFeatures = useCallback((card: CardSummary) => {
    setMenu(null);
    setFeatureMenuCardId(card.id);
  }, []);

  const featureMenuCard = useMemo(() => {
    if (!board || !featureMenuCardId) return null;
    for (const column of board.columns) {
      const found = column.cards.find((card) => card.id === featureMenuCardId);
      if (found) return found;
    }
    return null;
  }, [board, featureMenuCardId]);

  const onCreateFeature = useCallback(
    (slug: string, title: string, card?: CardSummary) =>
      createFeature(slug, title, card ? { cardId: card.id, features: card.features ?? [] } : undefined),
    [createFeature],
  );

  const onSetFeatureArchived = useCallback(
    (feature: Feature, archived: boolean) => setFeatureArchived(feature.id, archived),
    [setFeatureArchived],
  );

  const onSetCardFeatures = useCallback(
    (card: CardSummary, slugs: string[]) => setCardFeatures(card.id, slugs),
    [setCardFeatures],
  );

  const sheetCard = useMemo(() => {
    if (!board || !sheetCardId) return null;
    for (const column of board.columns) {
      const found = column.cards.find((card) => card.id === sheetCardId);
      if (found) return found;
    }
    return null;
  }, [board, sheetCardId]);

  const projectTarget =
    [...projects, ...archivedProjects].find((project) => project.id === projectTargetId) ?? null;
  const columnTarget = board?.columns.find((column) => column.id === columnTargetId) ?? null;

  const clearSheetState = useCallback(() => {
    setSheet(null);
    setSheetError(null);
    setProjectTargetId(null);
    setColumnTargetId(null);
  }, []);

  const closeSheet = useCallback(() => {
    if (busy) return;
    clearSheetState();
  }, [busy, clearSheetState]);

  const openSheet = useCallback((name: SheetName) => {
    setSheetError(null);
    setActionError(null);
    setSheet(name);
  }, []);

  const navigateToCard = useCallback(
    (card: { id: string }, machineId: string | null) => {
      if (!machineId) {
        nav.card({ card: card.id });
        return;
      }
      const params = { card: card.id, environment: machineId };
      nav.card(params as CardParams);
    },
    [nav],
  );

  const openCardSheet = useCallback((card: CardSummary) => {
    setMenu(null);
    setSheetCardId(card.id);
  }, []);

  const openSearch = useCallback(() => {
    searchBtnRef.current?.measureInWindow((x, y, width, height) => {
      // Search draws in the full-screen layer, which counts from the top of the screen too.
      setSearchOrigin({ x: x + width / 2, y: y + height / 2 });
      setMenu(null);
      setSearchOpen(true);
    });
  }, []);

  const onSelectBoard = useCallback(
    (machineId: string, projectId: string) => {
      setMenu(null);
      setSearchOpen(false);
      setSheetCardId(null);
      selectBoard(machineId, projectId);
    },
    [selectBoard],
  );

  const onSelectProject = useCallback(
    (id: string) => {
      setSheet(null);
      setSheetError(null);
      setActionError(null);
      if (id === selectedProjectId) return;
      setSearchOpen(false);
      setSheetCardId(null);
      selectProject(id);
    },
    [selectProject, selectedProjectId],
  );

  const onCreateProject = useCallback(
    (name: string) => {
      setSheetError(null);
      void createProject(name).then((error) => {
        if (error) setSheetError(error);
        else {
          setActionError(null);
          setSheet(null);
        }
      });
    },
    [createProject],
  );

  const onMoveCardFromSheet = useCallback(
    (card: CardSummary, columnId: number) => {
      setActionError(null);
      void moveCard(card, columnId).then((error) => {
        if (error) setActionError(error);
      });
    },
    [moveCard],
  );

  const onPriorityFromSheet = useCallback(
    (card: CardSummary, priority: CardSummary['priority']) => {
      if (!priority) return;
      setActionError(null);
      void setCardPriority(card, priority).then((error) => {
        if (error) setActionError(error);
      });
    },
    [setCardPriority],
  );

  const onOpenDependency = useCallback(
    (id: string) => {
      if (!board) return;
      for (const column of board.columns) {
        const found = column.cards.find((card) => card.id === id);
        if (found) {
          setSheetCardId(found.id);
          return;
        }
      }
    },
    [board],
  );

  const onOpenAgentFromSheet = useCallback(
    (card: CardSummary, agent: CardAgent) => {
      const machineId = boardMachineId ?? activeMachineId;
      if (!agent.live || !machineId) return;
      // The card stays open underneath, so Back from the agent returns to it.
      nav.agent({ environment: machineId, terminal: agent.address });
    },
    [activeMachineId, boardMachineId, nav],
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
        void moveColumn(columnTarget.id, index - 1).then((error) => {
          if (error) setSheetError(error);
          else {
            setActionError(null);
            setSheet(null);
          }
        });
        return;
      }
      if (value === 'right') {
        void moveColumn(columnTarget.id, index + 1).then((error) => {
          if (error) setSheetError(error);
          else {
            setActionError(null);
            setSheet(null);
          }
        });
        return;
      }
      if (value === 'done') {
        void setColumnDone(columnTarget.id, !columnTarget.done).then((error) => {
          if (error) setSheetError(error);
          else {
            setActionError(null);
            setSheet(null);
          }
        });
      }
    },
    [board, columnTarget, moveColumn, setColumnDone],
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
        void archiveProject(projectTarget.id).then((error) => {
          if (error) setSheetError(error);
          else {
            setActionError(null);
            clearSheetState();
          }
        });
      }
    },
    [archiveProject, clearSheetState, projectTarget],
  );

  const onConfirm = useCallback(() => {
    if (!confirm) return;
    const current = confirm;
    setConfirm(null);
    if (current.kind === 'project-delete') {
      void deleteProject(current.projectId).then((error) => {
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
      void deleteColumn(current.columnId).then((error) => {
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
    void deleteCard(current.card.id).then((error) => {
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
  }, [clearSheetState, confirm, deleteCard, deleteColumn, deleteProject]);

  const columnTargetIndex =
    board && columnTarget
      ? board.columns.findIndex((column) => column.id === columnTarget.id)
      : -1;
  const archivedCount = (board?.archived?.length ?? 0) + archivedProjects.length;
  const sheetBusy = busy;

  const openingFromMore = useCallback(
    (name: SheetName) => {
      setMenu(null);
      if (!online || !board) return;
      openSheet(name);
    },
    [board, online, openSheet],
  );

  const connecting = !envId && machines.some((machine) => machine.status === 'connecting');
  const waiting =
    !board && !loadError && (connecting || (Boolean(envId) && online && (loading || projects.length > 0)));

  // The header stays in every state while any machine is listed, so the board menu can
  // always switch to another machine's board.
  const chipName = board ? board.project.name : (activeMachine?.name ?? 'Choose a board');
  const header =
    boards.length > 0 ? (
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Pressable
            style={styles.chip}
            onPress={() => setMenu((current) => (current === 'boards' ? null : 'boards'))}
            accessibilityRole="button"
            accessibilityLabel={`${chipName}, switch board`}
          >
            {board ? (
              <View style={styles.kid}>
                <Text style={styles.kidText}>{board.project.id}</Text>
              </View>
            ) : null}
            <Text style={[styles.chipName, board ? null : styles.chipNameBare]} numberOfLines={1}>
              {chipName}
            </Text>
            <ChevronGlyph />
          </Pressable>
          <Pressable
            style={styles.iconButton}
            onPress={() => setMenu((current) => (current === 'actions' ? null : 'actions'))}
            accessibilityRole="button"
            accessibilityLabel="More actions"
          >
            <Icon name="dots" size={20} color={rd.text} />
          </Pressable>
        </View>
        {board && showFeatures ? (
          <Pressable
            style={[styles.iconButton, pickedFeature ? styles.iconButtonOn : null]}
            onPress={() => {
              setMenu(null);
              openSheet('features');
            }}
            accessibilityRole="button"
            accessibilityLabel="Features"
            accessibilityHint={lookCount ? `${lookCount} need a look` : undefined}
          >
            <Icon name="layers" size={19} color={pickedFeature ? '#11121c' : rd.text} />
            {lookCount ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{lookCount}</Text>
              </View>
            ) : null}
          </Pressable>
        ) : null}
        {board && model ? (
          <Pressable
            ref={searchBtnRef}
            style={styles.iconButton}
            onPress={openSearch}
            accessibilityRole="button"
            accessibilityLabel="Search cards"
          >
            <SearchGlyph size={19} />
          </Pressable>
        ) : null}
      </View>
    ) : null;

  let body: ReactNode;
  if (board && model) {
    const banners = (
      <>
        {!snapshotAvailable || needsPairing ? (
          <OfflineBanner
            name={envName}
            needsPairing={needsPairing}
            seenAt={seenAt}
            now={now}
            onPair={() => nav.pair()}
          />
        ) : null}
        {requestOffline && snapshotAvailable ? (
          <RetryBanner message="The kanban server didn't answer." onRetry={retry} />
        ) : null}
        {loadError ? <RetryBanner message={loadError} onRetry={retry} /> : null}
        {actionError ? <ErrorBanner message={actionError} /> : null}
        {pickedFeature ? (
          <View style={styles.filter}>
            <View style={styles.filterLabelRow}>
              <Text style={styles.filterLabel}>Showing the cards of</Text>
              <Pressable
                onPress={() => pickFeature(null)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Show all cards"
              >
                <Text style={styles.filterShowAll}>Show all</Text>
              </Pressable>
            </View>
            <Text style={styles.filterTitle}>{pickedFeature.title}</Text>
          </View>
        ) : null}
      </>
    );
    body = (
      <>
        {banners}
        {cardTotal === 0 ? (
          <Text style={styles.boardEmpty}>No cards on this board yet.</Text>
        ) : (
          <Lanes
            key={`${boardMachineId ?? activeMachineId ?? ''}:${board.project.id}`}
            columns={shownColumns}
            model={model}
            terminals={terminals}
            onOpenCard={openCardSheet}
            onCardFeatures={showFeatures ? onCardFeatures : undefined}
          />
        )}
      </>
    );
  } else if (waiting) {
    body = (
      <View style={styles.loadingWrap}>
        <LoadingBoard />
      </View>
    );
  } else if (loadError) {
    body = (
      <LoadError
        title="Couldn't load the board"
        message={loadError}
        onRetry={retry}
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
            onAction={retry}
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
          onAction={retry}
        />
      </View>
    );
  } else if (!online) {
    body = (
      <OfflineState
        name={envName}
        needsPairing={needsPairing}
        seenAt={seenAt}
        now={now}
        onPair={() => nav.pair()}
      />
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
    <View style={styles.root}>
      {header ? (
        <View style={styles.screen}>
          <View style={styles.content}>
            <View style={styles.page}>
              {header}
              {board && model ? body : <View style={styles.state}>{body}</View>}
            </View>
          </View>
          {/* Drawn in the full-screen layer, so the dim reaches every edge. The menus sit
              under the status bar's height, below the board chip as on the page. */}
          <SheetPortal>
            {menu ? (
              <Animated.View
                style={styles.menuBackdrop}
                entering={FadeIn.duration(180)}
                exiting={FadeOut.duration(140)}
              >
                <Pressable
                  style={StyleSheet.absoluteFill}
                  onPress={() => setMenu(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Close menu"
                />
              </Animated.View>
            ) : null}
            <View style={[styles.menuLayer, { top: insets.top }]} pointerEvents="box-none">
              {menu === 'boards' ? (
                <BoardMenu
                  machines={boards}
                  lists={lists}
                  activeMachineId={boardMachineId ?? activeMachineId}
                  activeProjectId={boardProjectId ?? selectedProjectId}
                  onSelect={onSelectBoard}
                />
              ) : null}
              {menu === 'actions' ? (
                <MoreMenu
                  canManage={Boolean(board) && online}
                  onColumns={() => openingFromMore('columns')}
                  onArchived={() => openingFromMore('archived')}
                  onBoards={() => openingFromMore('projects')}
                />
              ) : null}
            </View>
          </SheetPortal>
          {board && model ? (
            <SheetPortal>
              <SearchOverlay
                open={searchOpen}
                origin={searchOrigin}
                boardName={board.project.name}
                columns={columns}
                model={model}
                terminals={terminals}
                onOpenCard={openCardSheet}
                onClose={() => setSearchOpen(false)}
              />
            </SheetPortal>
          ) : null}
          {board && model && sheetCard && boardMachineId ? (
            <SheetPortal>
              <CardOverlay
                key={sheetCard.id}
                card={sheetCard}
                board={board}
                machineId={boardMachineId}
                model={model}
                terminals={terminals}
                online={online}
                busy={busy}
                onClose={() => setSheetCardId(null)}
                onOpenDependency={onOpenDependency}
                onMove={onMoveCardFromSheet}
                onPriority={onPriorityFromSheet}
                onOpenAgent={onOpenAgentFromSheet}
                features={showFeatures ? features : null}
                onPickFeature={pickFeature}
                onSetFeatures={onSetCardFeatures}
                onCreateFeature={(card, slug, title) => onCreateFeature(slug, title, card)}
              />
            </SheetPortal>
          ) : null}
        </View>
      ) : (
        body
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
            void renameProject(projectTarget.id, value).then((error) => {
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
            void setProjectFolder(projectTarget.id, value).then((error) => {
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
            void renameColumn(columnTarget.id, value).then((error) => {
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
            void createColumn(value).then((error) => {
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
            void deleteColumn(columnTarget.id, Number(value)).then((error) => {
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
            navigateToCard(card, boardMachineId ?? activeMachineId);
          }}
          onRestoreCard={(card) => {
            setSheetError(null);
            void restoreCard(card.id).then((error) => {
              if (error) setSheetError(error);
              else setActionError(null);
            });
          }}
          onDeleteCard={(card) =>
            setConfirm({ kind: 'card-delete', card, keepSheet: true })
          }
          onRestoreProject={(project) => {
            setSheetError(null);
            void restoreProject(project.id).then((error) => {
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
      {sheet === 'features' && board ? (
        <FeaturesSheet
          board={board}
          pickedSlug={pickedFeature?.slug ?? null}
          online={online}
          busy={sheetBusy}
          now={now}
          onPick={(slug) => {
            pickFeature(slug);
            clearSheetState();
          }}
          onCreate={(slug, title) => onCreateFeature(slug, title)}
          onSetArchived={onSetFeatureArchived}
          onClose={closeSheet}
        />
      ) : null}
      {featureMenuCard ? (
        <ChoiceSheet
          title="Show the cards of"
          options={featuresOfCard(featureMenuCard, features).map((feature) => ({
            value: feature.slug,
            label: feature.title,
          }))}
          value={pickedFeature?.slug ?? null}
          onPick={pickFeature}
          onClose={() => setFeatureMenuCardId(null)}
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
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  screen: {
    flex: 1,
  },
  content: {
    flex: 1,
    // The mock's 34 included 30 dp for a status bar; the page now starts below the real one.
    paddingTop: 4,
  },
  page: {
    flex: 1,
    minHeight: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    height: 46,
    paddingLeft: 7,
    paddingRight: 10,
    borderRadius: 12,
    backgroundColor: rd.card,
    flexShrink: 1,
    minWidth: 0,
  },
  kid: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  kidText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: rd.text,
  },
  chipName: {
    flexShrink: 1,
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    lineHeight: 19,
    color: rd.text,
  },
  // Without the project badge, the name needs the badge's left inset.
  chipNameBare: {
    marginLeft: 7,
  },
  iconButton: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: rd.card,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconButtonOn: {
    backgroundColor: rd.done,
  },
  badge: {
    position: 'absolute',
    // 17 across inside a 2 wide ring, as in the mock.
    top: 2,
    right: 2,
    minWidth: 21,
    height: 21,
    paddingHorizontal: 4,
    borderRadius: 11,
    backgroundColor: rd.done,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#11121e',
  },
  badgeText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 11,
    lineHeight: 13,
    color: '#11121c',
  },
  filter: {
    paddingTop: 10,
    paddingHorizontal: 16,
  },
  filterLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  filterLabel: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  filterShowAll: {
    fontFamily: fontFamilies.medium,
    fontSize: 13.5,
    lineHeight: 18,
    color: rd.dim,
  },
  filterTitle: {
    marginTop: 2,
    fontFamily: fontFamilies.semiBold,
    fontSize: 17,
    lineHeight: 22,
    color: rd.text,
  },
  boardEmpty: {
    marginTop: 18,
    marginHorizontal: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: rd.card,
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 18,
    color: rd.dim,
  },
  menuLayer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9,
  },
  menuBackdrop: {
    ...StyleSheet.absoluteFill,
    zIndex: 8,
    // Dims the board so the open menu stands out.
    backgroundColor: 'rgba(5,6,12,0.45)',
  },
  loadingWrap: {
    flex: 1,
    // The mock's 34 included 30 dp for a status bar; the page now starts below the real one.
    paddingTop: 4,
  },
  state: {
    flex: 1,
    minHeight: 0,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
});
