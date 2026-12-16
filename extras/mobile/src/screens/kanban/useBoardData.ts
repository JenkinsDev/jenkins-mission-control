import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useConnection, useCore, useInbox, useKanban } from '../../app/hooks';
import { terminalMap } from './agent.ts';
import { createKanbanApi, errorFrom, failure } from './api.ts';
import type { Board, CardSummary, ProjectWithCount } from './types.ts';

export function useBoardData() {
  const core = useCore();
  const snapshot = useKanban();
  const machines = useInbox().machines;
  const envId = snapshot.environment?.id ?? null;
  const machineId = envId ?? machines[0]?.id ?? null;
  const connection = useConnection(machineId);
  const api = useMemo(() => createKanbanApi(core.kanban.request), [core]);

  const [projects, setProjects] = useState<ProjectWithCount[]>([]);
  const [archivedProjects, setArchivedProjects] = useState<ProjectWithCount[]>([]);
  const [board, setBoard] = useState<Board | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [requestOffline, setRequestOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const loadSeq = useRef(0);
  const envRef = useRef<string | null>(null);

  const online = snapshot.available && !requestOffline;
  const needsPairing = connection?.status === 'unauthorised';
  const envName =
    snapshot.environment?.name ?? connection?.environment.name ?? 'The kanban machine';
  const seenAt = connection?.seenAt ?? null;

  const reload = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const list = await api.listProjects();
      if (seq !== loadSeq.current) return;
      const active = list.projects.filter((project) => !project.archived);
      const archived = list.projects.filter((project) => project.archived);
      const wanted =
        selectedRef.current && active.some((project) => project.id === selectedRef.current)
          ? selectedRef.current
          : (active[0]?.id ?? null);
      setProjects(active);
      setArchivedProjects(archived);
      if (!wanted) {
        setBoard(null);
        setSelectedProjectId(null);
        selectedRef.current = null;
        setLoading(false);
        setLoadError(null);
        setRequestOffline(false);
        return;
      }
      const nextBoard = await api.getBoard(wanted);
      if (seq !== loadSeq.current) return;
      setBoard(nextBoard);
      setSelectedProjectId(wanted);
      selectedRef.current = wanted;
      setLoading(false);
      setLoadError(null);
      setRequestOffline(false);
    } catch (error) {
      if (seq !== loadSeq.current) return;
      const problem = errorFrom(error);
      if (problem.code === 'offline') {
        setRequestOffline(true);
        setLoading(false);
      } else {
        setLoadError(problem.message);
        setLoading(false);
      }
    }
  }, [api]);

  useEffect(() => {
    if (envRef.current === envId) return;
    envRef.current = envId;
    loadSeq.current += 1;
    setProjects([]);
    setArchivedProjects([]);
    setBoard(null);
    setSelectedProjectId(null);
    selectedRef.current = null;
    setLoading(true);
    setLoadError(null);
    setRequestOffline(false);
  }, [envId]);

  useEffect(() => {
    if (!snapshot.available || !envId) return;
    void reload();
  }, [snapshot.available, snapshot.rev, snapshot.epoch, envId, retryTick, reload]);

  const terminals = useMemo(
    () => terminalMap(connection?.state?.terminals),
    [connection?.state?.terminals],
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

  const selectProject = useCallback(
    (id: string) => {
      if (id === selectedRef.current) return;
      // The current board stays until the new one is here.
      selectedRef.current = id;
      void reload();
    },
    [reload],
  );

  const createProject = useCallback(
    (name: string) =>
      attempt('Creating the project', async () => {
        const nextBoard = await api.createProject(name);
        setProjects((previous) =>
          [
            ...previous.filter((project) => project.id !== nextBoard.project.id),
            { ...nextBoard.project, cards: 0 },
          ].sort((a, b) => a.name.localeCompare(b.name)),
        );
        setBoard(nextBoard);
        setSelectedProjectId(nextBoard.project.id);
        selectedRef.current = nextBoard.project.id;
        setLoading(false);
        setLoadError(null);
        setRequestOffline(false);
      }),
    [api, attempt],
  );

  const createCard = useCallback(
    (title: string, columnId: number) =>
      attempt('Adding the card', async () => {
        await api.createCard(columnId, title);
        await reload();
      }),
    [api, attempt, reload],
  );

  const moveCard = useCallback(
    (card: CardSummary, columnId: number) =>
      attempt('Moving the card', async () => {
        await api.moveCard(card.id, columnId);
        await reload();
      }),
    [api, attempt, reload],
  );

  const createColumn = useCallback(
    (name: string) =>
      attempt('Adding the column', async () => {
        const projectId = board?.project.id ?? selectedRef.current;
        if (!projectId) throw new Error('No project is open.');
        await api.createColumn(projectId, name);
        await reload();
      }),
    [api, attempt, board, reload],
  );

  const renameColumn = useCallback(
    (columnId: number, name: string) =>
      attempt('Renaming the column', async () => {
        await api.updateColumn(columnId, { name });
        await reload();
      }),
    [api, attempt, reload],
  );

  const moveColumn = useCallback(
    (columnId: number, position: number) =>
      attempt('Moving the column', async () => {
        await api.updateColumn(columnId, { position });
        await reload();
      }),
    [api, attempt, reload],
  );

  const setColumnDone = useCallback(
    (columnId: number, done: boolean) =>
      attempt('Changing the column', async () => {
        await api.updateColumn(columnId, { done });
        await reload();
      }),
    [api, attempt, reload],
  );

  const deleteColumn = useCallback(
    (columnId: number, moveTo?: number) =>
      attempt('Deleting the column', async () => {
        await api.deleteColumn(columnId, moveTo);
        await reload();
      }),
    [api, attempt, reload],
  );

  const renameProject = useCallback(
    (projectId: string, name: string) =>
      attempt('Renaming the project', async () => {
        await api.updateProject(projectId, { name });
        await reload();
      }),
    [api, attempt, reload],
  );

  const setProjectFolder = useCallback(
    (projectId: string, folder: string) =>
      attempt('Setting the folder', async () => {
        await api.updateProject(projectId, { folder });
        await reload();
      }),
    [api, attempt, reload],
  );

  const archiveProject = useCallback(
    (projectId: string) =>
      attempt('Archiving the project', async () => {
        await api.updateProject(projectId, { archived: true });
        await reload();
      }),
    [api, attempt, reload],
  );

  const restoreProject = useCallback(
    (projectId: string) =>
      attempt('Restoring the project', async () => {
        await api.updateProject(projectId, { archived: false });
        await reload();
      }),
    [api, attempt, reload],
  );

  const deleteProject = useCallback(
    (projectId: string) =>
      attempt('Deleting the project', async () => {
        await api.deleteProject(projectId);
        await reload();
      }),
    [api, attempt, reload],
  );

  const restoreCard = useCallback(
    (cardId: string) =>
      attempt('Restoring the card', async () => {
        await api.restoreCard(cardId);
        await reload();
      }),
    [api, attempt, reload],
  );

  const deleteCard = useCallback(
    (cardId: string) =>
      attempt('Deleting the card', async () => {
        await api.deleteCard(cardId);
        await reload();
      }),
    [api, attempt, reload],
  );

  return {
    envId,
    machines,
    environments: machines,
    online,
    needsPairing,
    envName,
    seenAt,
    snapshotAvailable: snapshot.available,
    terminals,
    projects,
    archivedProjects,
    board,
    selectedProjectId,
    loading,
    loadError,
    requestOffline,
    busy,
    retry,
    reload,
    selectProject,
    createProject,
    createCard,
    moveCard,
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
  };
}
