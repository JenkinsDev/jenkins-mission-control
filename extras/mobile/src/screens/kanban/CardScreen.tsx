import { useCallback, useState, type ReactNode } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useNav, type CardParams } from '../../app/routes';
import {
  TitleBar,
  Empty,
  IconButton,
  KeyboardSpace,
  Screen,
  colors,
  spacing,
  typography,
  usePageInsets,
} from '../../ui/index';
import { CardDock } from './CardDock';
import { useCardExtras } from './CardExtras';
import { CardIntro } from './CardIntro';
import { CardMeta } from './CardMeta';
import { CardSheets, type Picker } from './CardSheets';
import { ChoiceSheet } from './ChoiceSheet';
import { noteAge } from './format.ts';
import { LINK_KINDS } from './model';
import { NoteRow, RAIL, railStyles } from './NoteRow';
import { StageTrack } from './StageTrack';
import {
  LoadError,
  LoadingCard,
  OfflineBanner,
  OfflineState,
  RetryBanner,
} from './states';
import type { LinkKind, Note } from './types';
import { useCardData } from './useCardData';
import { useNow } from './useNow';

export function CardScreen({ card: cardId, environment }: CardParams & { environment?: string }) {
  const nav = useNav();
  const now = useNow();
  const insets = usePageInsets();
  const data = useCardData(cardId, environment);
  const {
    card,
    board,
    edit,
    editing,
    conflict,
    conflictReloading,
    loadError,
    requestOffline,
    actionError,
    busy,
    noteDraft,
    setNoteDraft,
    editingNoteId,
    setEditingNoteId,
    sheetBusy,
    sheetError,
    needsPairing,
    envId,
    machines,
    envName,
    seenAt,
    snapshotAvailable,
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
    clearSheetError,
    clearActionError,
    keepEditing,
  } = data;

  const [picker, setPicker] = useState<Picker>(null);
  const [linkWay, setLinkWay] = useState<LinkKind | null>(null);
  const [linking, setLinking] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [noteMenu, setNoteMenu] = useState<Note | null>(null);
  const [confirm, setConfirm] = useState<'archive' | 'delete' | null>(null);
  const extras = useCardExtras({
    card,
    canEdit,
    busy,
    error: actionError,
    now,
    onClearError: clearActionError,
    onAddItem: addItem,
    onSetItemState: setItemState,
    onRemoveItem: removeItem,
  });

  const openMenu = useCallback(() => {
    if (!canAct) return;
    clearSheetError();
    setMenuOpen(true);
  }, [canAct, clearSheetError]);

  const closePicker = useCallback(() => {
    if (sheetBusy) return;
    setPicker(null);
    setLinkWay(null);
    clearSheetError();
  }, [clearSheetError, sheetBusy]);

  const noteCount = card?.notes.length ?? 0;
  const renderNote = useCallback(
    ({ item, index }: { item: Note; index: number }) => (
      <NoteRow
        note={item}
        last={index === noteCount - 1}
        editing={editingNoteId === item.id}
        canEdit={canEdit}
        busy={busy}
        now={now}
        onMenu={setNoteMenu}
        onCancel={() => setEditingNoteId(null)}
        onSave={(id, body) => {
          void saveNote(id, body);
        }}
      />
    ),
    [busy, canEdit, editingNoteId, noteCount, now, saveNote, setEditingNoteId],
  );

  const subtitle = [cardId, board?.project.name, card?.archived ? 'Archived' : null]
    .filter(Boolean)
    .join(' · ');
  const showStart = Boolean(card && !card.archived && (!agent || !agent.live));

  const backBar = (
        <TitleBar
          title={card?.title ?? cardId}
          lines={5}
          subtitle={card ? subtitle : undefined}
          onBack={() => nav.back()}
          actions={
            <IconButton
              icon="dots"
              label="Card actions"
              onPress={openMenu}
              disabled={!canAct}
            />
          }
        />
  );

  let content: ReactNode;
  if (card && board && edit) {
    content = (
      <View style={styles.flex}>
        <FlatList
          style={styles.flex}
          data={card.notes}
          keyExtractor={(note) => String(note.id)}
          renderItem={renderNote}
          ListHeaderComponent={
            <View>
              {backBar}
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
        {actionError ? <Text style={styles.actionError}>{actionError}</Text> : null}
              {extras.top ? <View style={styles.cardTop}>{extras.top}</View> : null}
              <StageTrack
                columns={board.columns}
                columnId={card.column_id}
                disabled={!canEdit}
                onMove={(id) => pickColumn(String(id))}
              />
              {sheetError && !picker && !linkWay ? (
                <Text style={styles.actionError}>{sheetError}</Text>
              ) : null}
              <CardMeta
                card={card}
                agent={agent}
                canEdit={canEdit}
                onPriority={() => {
                  clearSheetError();
                  setPicker({ kind: 'priority' });
                }}
                onLink={(way) => {
                  clearSheetError();
                  setLinkWay(way);
                }}
                onNewLink={() => {
                  clearSheetError();
                  setLinking(true);
                }}
                onAgent={openAgent}
              />
              <CardIntro
                card={card}
                edit={edit}
                editing={editing}
                conflict={conflict}
                busy={busy}
                conflictReloading={conflictReloading}
                canEdit={canEdit}
                onTitle={setTitle}
                onDescription={setDescription}
                onCancel={cancelEditing}
                onSave={() => {
                  void saveCard();
                }}
                onReloadConflict={() => {
                  void reloadForConflict();
                }}
                onKeepEditing={keepEditing}
              />
              <View style={[styles.made, noteCount ? null : styles.madeLast]}>
                {noteCount ? <View style={styles.rail} /> : null}
                <View style={styles.dot} />
                <Text style={styles.madeText}>Card made</Text>
                <Text style={styles.madeText}>{noteAge(card.created_at, now)}</Text>
              </View>
            </View>
          }
          ListFooterComponent={
            extras.historyRow ? <View style={styles.historyFoot}>{extras.historyRow}</View> : undefined
          }
          contentContainerStyle={{ paddingTop: insets.paddingTop, paddingBottom: spacing.x24 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        />
        <CardDock
          draft={noteDraft}
          busy={busy}
          canEdit={canEdit}
          canStart={showStart}
          onDraft={setNoteDraft}
          onAdd={() => {
            void submitNote();
          }}
          onStart={startAgent}
        />
      </View>
    );
  } else if (envId && !data.online) {
    content =
      snapshotAvailable && requestOffline ? (
        <LoadError
          title="Couldn't load the card"
          message="The kanban server didn't answer."
          onRetry={retry}
        />
      ) : (
        <OfflineState
          name={envName}
          needsPairing={needsPairing}
          seenAt={seenAt}
          now={now}
          onPair={() => nav.pair()}
        />
      );
  } else if (loadError) {
    content = <LoadError title="Couldn't load the card" message={loadError} onRetry={retry} />;
  } else if (!envId && machines.some((machine) => machine.status === 'connecting')) {
    content = <LoadingCard />;
  } else if (!envId && machines.length > 0 && machines.every((machine) => machine.status !== 'online')) {
    const pairing = machines.find((machine) => machine.status === 'unauthorised');
    content = (
      <OfflineState
        name={pairing?.name ?? envName}
        needsPairing={Boolean(pairing)}
        seenAt={seenAt}
        now={now}
        onPair={() => nav.pair()}
      />
    );
  } else if (!envId && !snapshotAvailable) {
    content = (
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
  } else {
    content = <LoadingCard />;
  }

  return (
    <Screen>
      <View style={styles.root}>
        {card && board && edit ? (
          <KeyboardSpace>{content}</KeyboardSpace>
        ) : (
          <ScrollView contentContainerStyle={[styles.grow, insets]}>
            {backBar}
            {content}
          </ScrollView>
        )}
        {linking ? (
          <ChoiceSheet
            title="Link a card"
            options={LINK_KINDS.map((way) => ({ value: way.key, label: way.label }))}
            value={null}
            onPick={(value) => {
              setLinking(false);
              setLinkWay(LINK_KINDS.find((way) => way.key === value) ?? null);
            }}
            onClose={() => setLinking(false)}
            cancelLabel="Cancel"
          />
        ) : null}
        {noteMenu ? (
          <ChoiceSheet
            title="Note"
            options={[
              ...(noteMenu.author === 'you' ? [{ value: 'edit', label: 'Edit' }] : []),
              { value: 'delete', label: 'Delete', danger: true },
            ]}
            value={null}
            onPick={(value) => {
              const id = noteMenu.id;
              setNoteMenu(null);
              clearActionError();
              if (value === 'edit') setEditingNoteId(id);
              else void deleteNote(id);
            }}
            onClose={() => setNoteMenu(null)}
            cancelLabel="Cancel"
          />
        ) : null}
        {extras.sheets}
        {card ? (
          <CardSheets
            card={card}
            board={board}
            menuOpen={menuOpen}
            picker={picker}
            linkWay={linkWay}
            confirm={confirm}
            sheetBusy={sheetBusy}
            sheetError={sheetError}
            onMenuPick={(value) => {
              setMenuOpen(false);
              if (value === 'edit') startEditing();
              else if (value === 'archive') setConfirm('archive');
              else if (value === 'delete') setConfirm('delete');
              else if (value === 'restore') void restoreCard();
            }}
            onCloseMenu={() => setMenuOpen(false)}
            onPick={(value) => {
              const run = picker?.kind === 'column' ? pickColumn(value) : pickPriority(value);
              void run.then((ok) => {
                if (ok) setPicker(null);
              });
            }}
            onClosePicker={closePicker}
            onAddLink={(way, otherId) => {
              void addLink(way, otherId).then((ok) => {
                if (ok) setLinkWay(null);
              });
            }}
            onRemoveLink={(linkId) => {
              void removeLink(linkId).then((ok) => {
                if (ok) setLinkWay(null);
              });
            }}
            onOpenOtherCard={(id) => {
              setLinkWay(null);
              const params = environment ? { card: id, environment } : { card: id };
              nav.card(params as CardParams);
            }}
            onConfirm={() => {
              const kind = confirm;
              setConfirm(null);
              if (kind === 'archive') void archiveCard();
              else if (kind === 'delete') void deleteCard();
            }}
            onCancelConfirm={() => setConfirm(null)}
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
  flex: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x24,
  },
  grow: {
    flexGrow: 1,
  },
  actionError: {
    ...typography.small,
    color: colors.blocked,
    paddingHorizontal: spacing.x16,
    paddingBottom: spacing.x8,
  },
  cardTop: {
    paddingHorizontal: spacing.screenEdge,
  },
  historyFoot: {
    paddingHorizontal: spacing.screenEdge,
  },
  // The history's first line. NoteRow draws the rest of the rail.
  made: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingLeft: spacing.screenEdge + RAIL,
    paddingRight: spacing.screenEdge,
    paddingBottom: spacing.x20,
  },
  madeLast: {
    paddingBottom: 0,
  },
  madeText: {
    ...typography.small,
    color: colors.dim,
  },
  rail: {
    ...railStyles.rail,
    top: railStyles.dot.top,
  },
  dot: {
    ...railStyles.dot,
    backgroundColor: colors.idle,
  },
});
