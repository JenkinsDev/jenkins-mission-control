import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useConnection, useCore, useInbox, useKanban } from '../../app/hooks';
import type { KanbanBoardMachine } from '../../core/kanban.ts';
import { chooseActive } from './active.ts';
import { terminalMap } from './agent.ts';
import { createKanbanApi, errorFrom, failure } from './api.ts';
import type { Board, CardSummary, Priority, ProjectWithCount } from './types.ts';

export interface MachineLists {
  projects: ProjectWithCount[];
  archived: ProjectWithCount[];
  loading: boolean;
  loaded: boolean;
  error: string | null;
  offline: boolean;
}

const EMPTY_LISTS: MachineLists = {
  projects: [],
  archived: [],
  loading: false,
  loaded: false,
  error: null,
  offline: false,
};

export function useBoardData() {
  const core = useCore();
  const snapshot = useKanban();
  const boards: KanbanBoardMachine[] = snapshot.boards;
  const inboxMachines = useInbox().machines;
  const [activeMachineId, setActiveMachineId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [lists, setLists] = useState<Record<string, MachineLists>>({});
  const [board, setBoard] = useState<Board | null>(null);
  const [boardMachineId, setBoardMachineId] = useState<string | null>(null);
  const [boardProjectId, setBoardProjectId] = useState<string | null>(null);
  // The machine the user last picked a board on. The offline fallback leaves it alone.
  const [pickedMachineId, setPickedMachineId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [requestOffline, setRequestOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  const activeMachineRef = useRef<string | null>(null);
  const selectedProjectRef = useRef<string | null>(null);
  const boardRef = useRef<Board | null>(null);
  const boardMachineRef = useRef<string | null>(null);
  const boardProjectRef = useRef<string | null>(null);
  activeMachineRef.current = activeMachineId;
  selectedProjectRef.current = selectedProjectId;
  boardRef.current = board;
  boardMachineRef.current = boardMachineId;
  boardProjectRef.current = boardProjectId;

  const listSeq = useRef<Record<string, number>>({});
  const boardSeq = useRef(0);

  const apiOn = useCallback(
    (machineId: string) =>
      createKanbanApi((method, path, body) =>
        core.kanban.requestOn(machineId, method, path, body),
      ),
    [core],
  );

  const loadProjects = useCallback(
    async (machineId: string) => {
      const seq = (listSeq.current[machineId] ?? 0) + 1;
      listSeq.current[machineId] = seq;
      setLists((previous) => {
        const old = previous[machineId] ?? EMPTY_LISTS;
        return {
          ...previous,
          [machineId]: { ...old, loading: true },
        };
      });
      try {
        const list = await apiOn(machineId).listProjects();
        if (listSeq.current[machineId] !== seq) return;
        const projects = list.projects.filter((project) => !project.archived);
        const archived = list.projects.filter((project) => project.archived);
        setLists((previous) => ({
          ...previous,
          [machineId]: {
            projects,
            archived,
            loading: false,
            loaded: true,
            error: null,
            offline: false,
          },
        }));
        if (activeMachineRef.current === machineId) setRequestOffline(false);
      } catch (error) {
        if (listSeq.current[machineId] !== seq) return;
        const problem = errorFrom(error);
        if (problem.code === 'offline') {
          setLists((previous) => {
            const old = previous[machineId] ?? EMPTY_LISTS;
            return {
              ...previous,
              [machineId]: { ...old, loading: false, offline: true },
            };
          });
          if (activeMachineRef.current === machineId) {
            setRequestOffline(true);
            if (!boardRef.current) setLoading(false);
          }
        } else {
          setLists((previous) => {
            const old = previous[machineId] ?? EMPTY_LISTS;
            return {
              ...previous,
              [machineId]: { ...old, loading: false, error: problem.message },
            };
          });
          if (activeMachineRef.current === machineId && !boardRef.current) {
            setLoadError(problem.message);
            setLoading(false);
          }
        }
      }
    },
    [apiOn],
  );

  const loadBoard = useCallback(
    async (machineId: string, projectId: string) => {
      const seq = ++boardSeq.current;
      try {
        const nextBoard = await apiOn(machineId).getBoard(projectId);
        if (seq !== boardSeq.current) return;
        setBoard(nextBoard);
        setBoardMachineId(machineId);
        setBoardProjectId(projectId);
        setLoading(false);
        setLoadError(null);
        setRequestOffline(false);
      } catch (error) {
        if (seq !== boardSeq.current) return;
        const problem = errorFrom(error);
        if (boardMachineRef.current !== machineId) {
          setBoard(null);
          setBoardMachineId(null);
          setBoardProjectId(null);
        }
        if (problem.code === 'offline') {
          setRequestOffline(true);
          setLoading(false);
        } else {
          setLoadError(problem.message);
          setLoading(false);
        }
      }
    },
    [apiOn],
  );

  // Every online machine's boards are read through its own kanban server.
  useEffect(() => {
    for (const machine of boards) {
      if (!machine.online) continue;
      void loadProjects(machine.id);
    }
  }, [boards, loadProjects, retryTick, snapshot.epoch, snapshot.rev]);

  // Keep the active machine while it is there and online. When it is offline and none of
  // its boards is loaded, move to an online machine, unless the user picked it.
  useEffect(() => {
    const choice = chooseActive({
      machines: boards,
      lists,
      activeMachineId,
      boardMachineId,
      pickedMachineId,
    });
    if (!choice) return;
    setActiveMachineId(choice.machineId);
    setSelectedProjectId(choice.projectId);
  }, [activeMachineId, boardMachineId, boards, lists, pickedMachineId]);

  // Pick a board when none is chosen, or when the chosen one disappeared.
  useEffect(() => {
    if (!activeMachineId) return;
    const list = lists[activeMachineId];
    if (!list) return;
    if (selectedProjectId && list.projects.some((project) => project.id === selectedProjectId)) {
      return;
    }
    const first = list.projects[0];
    if (first) {
      setSelectedProjectId(first.id);
      return;
    }
    if (list.loaded && !list.projects.length) {
      if (selectedProjectId) {
        setSelectedProjectId(null);
        return;
      }
      const other = boards.find(
        (machine) =>
          machine.id !== activeMachineId &&
          (lists[machine.id]?.projects.length ?? 0) > 0,
      );
      if (other) {
        setActiveMachineId(other.id);
        setSelectedProjectId(lists[other.id].projects[0].id);
        return;
      }
      const otherLoading = boards.some(
        (machine) =>
          machine.online &&
          machine.id !== activeMachineId &&
          (lists[machine.id]?.loading ?? true),
      );
      if (otherLoading) return;
      setBoard(null);
      setBoardMachineId(null);
      setBoardProjectId(null);
      setLoading(false);
    }
  }, [activeMachineId, boards, lists, selectedProjectId]);

  const activeMachine = useMemo(
    () => boards.find((machine) => machine.id === activeMachineId) ?? null,
    [boards, activeMachineId],
  );
  const activeOnline = activeMachine?.online ?? false;

  useEffect(() => {
    setRequestOffline(false);
    setLoadError(null);
  }, [activeMachineId]);

  useEffect(() => {
    if (!activeMachineId || !selectedProjectId) return;
    void loadBoard(activeMachineId, selectedProjectId);
  }, [
    activeMachineId,
    activeOnline,
    loadBoard,
    retryTick,
    selectedProjectId,
    snapshot.epoch,
    snapshot.rev,
  ]);

  const activeConnection = useConnection(activeMachineId);
  const boardConnection = useConnection(boardMachineId ?? activeMachineId);
  const activeList = activeMachineId ? lists[activeMachineId] : undefined;
  const online = activeOnline && !requestOffline;
  const snapshotAvailable = activeMachine ? activeOnline : snapshot.available;
  const needsPairing = activeConnection?.status === 'unauthorised';
  const envName =
    activeMachine?.name ??
    activeConnection?.environment.name ??
    snapshot.environment?.name ??
    'The kanban machine';
  const seenAt = activeConnection?.seenAt ?? null;

  const terminals = useMemo(
    () => terminalMap(boardConnection?.state?.terminals),
    [boardConnection?.state?.terminals],
  );

  const retry = useCallback(() => {
    setLoadError(null);
    setRequestOffline(false);
    setLoading((previous) => (board ? previous : true));
    setRetryTick((tick) => tick + 1);
    core.resume();
  }, [board, core]);

  const attempt = useCallback(
    async (what: string, fn: () => Promise<void>): Promise<string | null> => {
      setBusy(true);
      try {
        await fn();
        return null;
      } catch (error) {
        return failure(what, error);
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const refresh = useCallback(
    async (machineId: string) => {
      await loadProjects(machineId);
      if (activeMachineRef.current === machineId && selectedProjectRef.current) {
        await loadBoard(machineId, selectedProjectRef.current);
      }
    },
    [loadBoard, loadProjects],
  );

  const selectBoard = useCallback((machineId: string, projectId: string) => {
    if (!boardRef.current) setLoading(true);
    setPickedMachineId(machineId);
    setActiveMachineId(machineId);
    setSelectedProjectId(projectId);
    setLoadError(null);
    setRequestOffline(false);
  }, []);

  const selectProject = useCallback((id: string) => {
    const machineId = activeMachineRef.current;
    if (!machineId || id === selectedProjectRef.current) return;
    if (!boardRef.current) setLoading(true);
    setSelectedProjectId(id);
    setLoadError(null);
    setRequestOffline(false);
  }, []);

  const createProject = useCallback(
    (name: string) =>
      attempt('Creating the project', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        const nextBoard = await apiOn(machineId).createProject(name);
        activeMachineRef.current = machineId;
        selectedProjectRef.current = nextBoard.project.id;
        boardRef.current = nextBoard;
        boardMachineRef.current = machineId;
        boardProjectRef.current = nextBoard.project.id;
        setActiveMachineId(machineId);
        setSelectedProjectId(nextBoard.project.id);
        setBoard(nextBoard);
        setBoardMachineId(machineId);
        setBoardProjectId(nextBoard.project.id);
        setLoading(false);
        setLoadError(null);
        setRequestOffline(false);
        await loadProjects(machineId);
      }),
    [apiOn, attempt, loadProjects],
  );

  const createCard = useCallback(
    (title: string, columnId: number) =>
      attempt('Adding the card', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).createCard(columnId, title);
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const moveCard = useCallback(
    (card: CardSummary, columnId: number) =>
      attempt('Moving the card', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).moveCard(card.id, columnId);
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const setPriority = useCallback(
    (card: CardSummary, priority: Priority) =>
      attempt('Setting the priority', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).setPriority(card.id, priority);
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const createColumn = useCallback(
    (name: string) =>
      attempt('Adding the column', async () => {
        const machineId = activeMachineRef.current;
        const projectId = boardProjectRef.current ?? selectedProjectRef.current;
        if (!machineId) throw new Error('No machine is available.');
        if (!projectId) throw new Error('No project is open.');
        await apiOn(machineId).createColumn(projectId, name);
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const renameColumn = useCallback(
    (columnId: number, name: string) =>
      attempt('Renaming the column', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).updateColumn(columnId, { name });
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const moveColumn = useCallback(
    (columnId: number, position: number) =>
      attempt('Moving the column', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).updateColumn(columnId, { position });
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const setColumnDone = useCallback(
    (columnId: number, done: boolean) =>
      attempt('Changing the column', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).updateColumn(columnId, { done });
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const deleteColumn = useCallback(
    (columnId: number, moveTo?: number) =>
      attempt('Deleting the column', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).deleteColumn(columnId, moveTo);
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const renameProject = useCallback(
    (projectId: string, name: string) =>
      attempt('Renaming the project', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).updateProject(projectId, { name });
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const setProjectFolder = useCallback(
    (projectId: string, folder: string) =>
      attempt('Setting the folder', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).updateProject(projectId, { folder });
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const archiveProject = useCallback(
    (projectId: string) =>
      attempt('Archiving the project', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).updateProject(projectId, { archived: true });
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const restoreProject = useCallback(
    (projectId: string) =>
      attempt('Restoring the project', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).updateProject(projectId, { archived: false });
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const deleteProject = useCallback(
    (projectId: string) =>
      attempt('Deleting the project', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).deleteProject(projectId);
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const restoreCard = useCallback(
    (cardId: string) =>
      attempt('Restoring the card', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).restoreCard(cardId);
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const deleteCard = useCallback(
    (cardId: string) =>
      attempt('Deleting the card', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).deleteCard(cardId);
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const createFeature = useCallback(
    (slug: string, title: string, addTo?: { cardId: string; features: string[] }) =>
      attempt('Creating the feature', async () => {
        const machineId = activeMachineRef.current;
        const projectId = boardProjectRef.current ?? selectedProjectRef.current;
        if (!machineId || !projectId) throw new Error('No board is open.');
        const api = apiOn(machineId);
        await api.createFeature(projectId, slug, title);
        if (addTo) await api.setCardFeatures(addTo.cardId, [...addTo.features, slug]);
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const setFeatureArchived = useCallback(
    (featureId: number, archived: boolean) =>
      attempt(archived ? 'Archiving the feature' : 'Restoring the feature', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).updateFeature(featureId, { archived });
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  const setCardFeatures = useCallback(
    (cardId: string, features: string[]) =>
      attempt('Changing the features', async () => {
        const machineId = activeMachineRef.current;
        if (!machineId) throw new Error('No machine is available.');
        await apiOn(machineId).setCardFeatures(cardId, features);
        await refresh(machineId);
      }),
    [apiOn, attempt, refresh],
  );

  return {
    boards,
    lists,
    activeMachine,
    activeMachineId,
    boardMachineId,
    selectedProjectId,
    boardProjectId,
    inboxMachines,
    envId: activeMachineId,
    online,
    needsPairing,
    envName,
    seenAt,
    snapshotAvailable,
    terminals,
    projects: activeList?.projects ?? [],
    archivedProjects: activeList?.archived ?? [],
    board,
    loading,
    loadError,
    requestOffline,
    busy,
    retry,
    selectBoard,
    selectProject,
    createProject,
    createCard,
    moveCard,
    setPriority,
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
  };
}
