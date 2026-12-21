import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useConnection, useCore, useInbox, useKanban } from '../../app/hooks';
import { useNav, type NewParams } from '../../app/routes';
import { agentView, terminalMap } from './agent.ts';
import { cardBrief } from './brief.ts';
import { createKanbanApi, errorFrom, failure } from './api.ts';
import { editOf, refreshEdit, type CardEdit } from './edit.ts';
import { priorityValue } from './model.ts';
import type { Board, Card, ItemKind, ItemPatch, ItemState, LinkKind } from './types.ts';

export function useCardData(cardId: string, environmentId?: string | null) {
  const core = useCore();
  const nav = useNav();
  const snapshot = useKanban();
  const machines = useInbox().machines;
  const fallbackId = snapshot.environment?.id ?? machines[0]?.id ?? null;
  const machineId = environmentId ?? fallbackId;
  const connection = useConnection(machineId);
  const boardMachine = snapshot.boards.find((machine) => machine.id === machineId) ?? null;
  const machineAvailable = boardMachine ? boardMachine.online : snapshot.available;
  const api = useMemo(
    () =>
      createKanbanApi((method, path, body) =>
        core.kanban.requestOn(machineId ?? '', method, path, body),
      ),
    [core, machineId],
  );

  const [card, setCard] = useState<Card | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [edit, setEdit] = useState<CardEdit | null>(null);
  const [editing, setEditing] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [conflictReloading, setConflictReloading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [requestOffline, setRequestOffline] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [noteDraft, setNoteDraft] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const loadSeq = useRef(0);

  const online = machineAvailable && !requestOffline;
  const needsPairing = connection?.status === 'unauthorised';
  const envName =
    boardMachine?.name ??
    snapshot.environment?.name ??
    connection?.environment.name ??
    'The kanban machine';
  const seenAt = connection?.seenAt ?? null;
  const canAct = online && Boolean(card) && !notFound;
  const canEdit = canAct && !card?.archived;

  const load = useCallback(
    async (forceText = false) => {
      const seq = ++loadSeq.current;
      try {
        const nextCard = await api.getCard(cardId);
        if (seq !== loadSeq.current) return;
        const nextBoard = await api.getBoard(nextCard.project_id);
        if (seq !== loadSeq.current) return;
        setCard(nextCard);
        setBoard(nextBoard);
        setEdit((previous) => {
          if (!previous || forceText) return editOf(nextCard);
          return refreshEdit(previous, nextCard);
        });
        if (forceText) {
          setEditing(false);
          setConflict(false);
        }
        setLoading(false);
        setLoadError(null);
        setNotFound(false);
        setRequestOffline(false);
      } catch (error) {
        if (seq !== loadSeq.current) return;
        const problem = errorFrom(error);
        if (problem.code === 'not_found') {
          setNotFound(true);
          setLoadError(problem.message || 'This card no longer exists.');
          setLoading(false);
        } else if (problem.code === 'offline') {
          setRequestOffline(true);
          setLoading(false);
        } else {
          setLoadError(problem.message);
          setLoading(false);
        }
      }
    },
    [api, cardId],
  );

  useEffect(() => {
    if (!machineAvailable || !machineId) return;
    void load();
  }, [machineAvailable, snapshot.rev, snapshot.epoch, machineId, retryTick, load]);

  const terminals = useMemo(
    () => terminalMap(connection?.state?.terminals),
    [connection?.state?.terminals],
  );
  const agent = useMemo(
    () => agentView(card?.agent ?? null, terminals),
    [card?.agent, terminals],
  );

  const retry = useCallback(() => {
    setLoadError(null);
    setNotFound(false);
    setActionError(null);
    setRequestOffline(false);
    setLoading((previous) => (card ? previous : true));
    setRetryTick((tick) => tick + 1);
    core.resume();
  }, [card, core]);

  const applyCard = useCallback((updated: Card) => {
    setCard(updated);
    setEdit((previous) => (previous ? refreshEdit(previous, updated) : editOf(updated)));
  }, []);

  const refreshCard = useCallback(async () => {
    const updated = await api.getCard(cardId);
    applyCard(updated);
  }, [api, cardId, applyCard]);

  const reloadForConflict = useCallback(async () => {
    setConflictReloading(true);
    await load(true);
    setConflictReloading(false);
  }, [load]);

  const startEditing = useCallback(() => {
    if (!canEdit) return;
    setActionError(null);
    setEditing(true);
  }, [canEdit]);

  const cancelEditing = useCallback(() => {
    setEdit(card ? editOf(card) : null);
    setEditing(false);
    setConflict(false);
    setActionError(null);
  }, [card]);

  const setTitle = useCallback((text: string) => {
    setEdit((previous) => (previous ? { ...previous, title: text } : previous));
  }, []);

  const setDescription = useCallback((text: string) => {
    setEdit((previous) => (previous ? { ...previous, description: text } : previous));
  }, []);

  const saveCard = useCallback(async () => {
    if (!card || !edit || busy || !canEdit) return;
    setBusy(true);
    setActionError(null);
    try {
      const updated = await api.updateCard(card.id, {
        title: edit.title,
        description: edit.description,
        rev: edit.baseRev,
      });
      setCard(updated);
      setEdit(editOf(updated));
      setEditing(false);
      setConflict(false);
    } catch (error) {
      if (errorFrom(error).code === 'conflict') setConflict(true);
      else setActionError(failure('Saving the card', error));
    } finally {
      setBusy(false);
    }
  }, [api, busy, canEdit, card, edit]);

  const submitNote = useCallback(async () => {
    if (!card || busy || !canEdit || !noteDraft.trim()) return;
    setBusy(true);
    setActionError(null);
    try {
      const note = await api.addNote(card.id, 'you', noteDraft);
      setCard((previous) =>
        previous ? { ...previous, notes: [...previous.notes, note] } : previous,
      );
      setNoteDraft('');
    } catch (error) {
      setActionError(failure('Adding the note', error));
    } finally {
      setBusy(false);
    }
  }, [api, busy, canEdit, card, noteDraft]);

  const saveNote = useCallback(
    async (noteId: number, body: string) => {
      if (!card || busy || !canEdit || !body.trim()) return;
      setBusy(true);
      setActionError(null);
      try {
        const updated = await api.updateNote(noteId, body);
        setCard((previous) =>
          previous
            ? {
                ...previous,
                notes: previous.notes.map((note) => (note.id === updated.id ? updated : note)),
              }
            : previous,
        );
        setEditingNoteId(null);
      } catch (error) {
        setActionError(failure('Saving the note', error));
      } finally {
        setBusy(false);
      }
    },
    [api, busy, canEdit, card],
  );

  const deleteNote = useCallback(
    async (noteId: number) => {
      if (!card || busy || !canEdit) return;
      setBusy(true);
      setActionError(null);
      try {
        await api.deleteNote(noteId);
        setCard((previous) =>
          previous
            ? { ...previous, notes: previous.notes.filter((note) => note.id !== noteId) }
            : previous,
        );
        if (editingNoteId === noteId) setEditingNoteId(null);
      } catch (error) {
        setActionError(failure('Deleting the note', error));
      } finally {
        setBusy(false);
      }
    },
    [api, busy, canEdit, card, editingNoteId],
  );

  const addItem = useCallback(
    async (text: string, kind?: ItemKind): Promise<boolean> => {
      if (!card || busy || !canEdit || !text.trim()) return false;
      setBusy(true);
      setActionError(null);
      try {
        const updated = await api.addItems(card.id, [
          kind === undefined ? { text } : { text, kind },
        ]);
        applyCard(updated);
        return true;
      } catch (error) {
        setActionError(failure('Adding the item', error));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [api, applyCard, busy, canEdit, card],
  );

  const setItemState = useCallback(
    async (itemId: number, state: ItemState, note?: string | null): Promise<boolean> => {
      if (!card || busy || !canEdit) return false;
      setBusy(true);
      setActionError(null);
      try {
        const patch: ItemPatch = { state };
        if (note !== undefined) patch.note = note;
        const updated = await api.updateItem(itemId, patch);
        applyCard(updated);
        return true;
      } catch (error) {
        setActionError(failure('Updating the item', error));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [api, applyCard, busy, canEdit, card],
  );

  const removeItem = useCallback(
    async (itemId: number): Promise<boolean> => {
      if (!card || busy || !canEdit) return false;
      setBusy(true);
      setActionError(null);
      try {
        await api.deleteItem(itemId);
        setCard((previous) =>
          previous
            ? {
                ...previous,
                items: (previous.items ?? []).filter((item) => item.id !== itemId),
              }
            : previous,
        );
        return true;
      } catch (error) {
        setActionError(failure('Removing the item', error));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [api, busy, canEdit, card],
  );

  const pickColumn = useCallback(
    async (value: string): Promise<boolean> => {
      if (!card || sheetBusy) return false;
      const columnId = Number(value);
      if (columnId === card.column_id) return true;
      setSheetBusy(true);
      setSheetError(null);
      try {
        const updated = await api.moveCard(card.id, columnId);
        applyCard(updated);
        setActionError(null);
        return true;
      } catch (error) {
        setSheetError(failure('Moving the card', error));
        return false;
      } finally {
        setSheetBusy(false);
      }
    },
    [api, applyCard, card, sheetBusy],
  );

  const pickPriority = useCallback(
    async (value: string): Promise<boolean> => {
      if (!card || sheetBusy) return false;
      const priority = priorityValue(Number(value));
      setSheetBusy(true);
      setSheetError(null);
      try {
        const updated = await api.setPriority(card.id, priority);
        applyCard(updated);
        setActionError(null);
        return true;
      } catch (error) {
        setSheetError(failure('Setting the priority', error));
        return false;
      } finally {
        setSheetBusy(false);
      }
    },
    [api, applyCard, card, sheetBusy],
  );

  const addLink = useCallback(
    async (way: LinkKind, otherId: string): Promise<boolean> => {
      if (!card || sheetBusy) return false;
      setSheetBusy(true);
      setSheetError(null);
      try {
        const link = way.make(card.id, otherId);
        await api.addLink(link.kind, link.from, link.to);
        await refreshCard();
        setActionError(null);
        return true;
      } catch (error) {
        setSheetError(failure('Adding the link', error));
        return false;
      } finally {
        setSheetBusy(false);
      }
    },
    [api, card, refreshCard, sheetBusy],
  );

  const removeLink = useCallback(
    async (linkId: number): Promise<boolean> => {
      if (!card || sheetBusy) return false;
      setSheetBusy(true);
      setSheetError(null);
      try {
        await api.deleteLink(linkId);
        await refreshCard();
        setActionError(null);
        return true;
      } catch (error) {
        setSheetError(failure('Removing the link', error));
        return false;
      } finally {
        setSheetBusy(false);
      }
    },
    [api, card, refreshCard, sheetBusy],
  );

  const archiveCard = useCallback(async (): Promise<boolean> => {
    if (!card || busy) return false;
    setBusy(true);
    setActionError(null);
    try {
      await api.archiveCard(card.id);
      nav.back();
      return true;
    } catch (error) {
      setActionError(failure('Archiving the card', error));
      return false;
    } finally {
      setBusy(false);
    }
  }, [api, busy, card, nav]);

  const restoreCard = useCallback(async (): Promise<boolean> => {
    if (!card || busy) return false;
    setBusy(true);
    setActionError(null);
    try {
      const updated = await api.restoreCard(card.id);
      applyCard(updated);
      return true;
    } catch (error) {
      setActionError(failure('Restoring the card', error));
      return false;
    } finally {
      setBusy(false);
    }
  }, [api, applyCard, busy, card]);

  const deleteCard = useCallback(async (): Promise<boolean> => {
    if (!card || busy) return false;
    setBusy(true);
    setActionError(null);
    try {
      await api.deleteCard(card.id);
      nav.back();
      return true;
    } catch (error) {
      setActionError(failure('Deleting the card', error));
      return false;
    } finally {
      setBusy(false);
    }
  }, [api, busy, card, nav]);

  const openAgent = useCallback(() => {
    if (!card?.agent || !agent?.live || !machineId) return;
    nav.agent({ environment: machineId, terminal: card.agent });
  }, [agent, card, machineId, nav]);

  const startAgent = useCallback(() => {
    if (!card || !canEdit) return;
    const params: NewParams = { message: cardBrief(card) };
    if (machineId) params.environment = machineId;
    if (board?.project.folder) params.folder = board.project.folder;
    nav.newAgent(params);
  }, [board, canEdit, card, machineId, nav]);

  const clearSheetError = useCallback(() => setSheetError(null), []);
  const clearActionError = useCallback(() => setActionError(null), []);
  const keepEditing = useCallback(() => setConflict(false), []);

  return {
    card,
    board,
    edit,
    editing,
    conflict,
    conflictReloading,
    loading,
    loadError,
    notFound,
    requestOffline,
    actionError,
    busy,
    noteDraft,
    setNoteDraft,
    editingNoteId,
    setEditingNoteId,
    sheetBusy,
    sheetError,
    clearSheetError,
    online,
    needsPairing,
    envId: machineId,
    machines,
    envName,
    seenAt,
    snapshotAvailable: machineAvailable,
    canAct,
    canEdit,
    agent,
    retry,
    reloadForConflict,
    startEditing,
    cancelEditing,
    setTitle,
    setDescription,
    saveCard,
    submitNote,
    saveNote,
    deleteNote,
    addItem,
    setItemState,
    removeItem,
    pickColumn,
    pickPriority,
    addLink,
    removeLink,
    archiveCard,
    restoreCard,
    deleteCard,
    openAgent,
    startAgent,
    clearActionError,
    keepEditing,
  };
}
