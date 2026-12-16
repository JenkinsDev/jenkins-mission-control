import { useCallback, useState, type ReactNode } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useNav, type CardParams } from '../../app/routes';
import {
  BackBar,
  Button,
  Empty,
  IconButton,
  KeyboardSpace,
  Screen,
  colors,
  fontFamilies,
  radii,
  spacing,
  typography,
  usePageInsets,
} from '../../ui/index';
import { CardIntro } from './CardIntro';
import { CardMeta } from './CardMeta';
import { CardSheets, type Picker } from './CardSheets';
import { ChoiceSheet } from './ChoiceSheet';
import { NoteRow } from './NoteRow';
import { columnOfCard } from './model';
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

export function CardScreen({ card: cardId }: CardParams) {
  const nav = useNav();
  const now = useNow();
  const insets = usePageInsets();
  const data = useCardData(cardId);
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [noteMenu, setNoteMenu] = useState<Note | null>(null);
  const [confirm, setConfirm] = useState<'archive' | 'delete' | null>(null);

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
        first={index === 0}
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

  const subtitle =
    card && board
      ? `${board.project.name} · ${columnOfCard(board, card.column_id) || 'Unknown column'}`
      : undefined;
  const showStart = Boolean(card && !card.archived && (!agent || !agent.live));

  const backBar = (
        <BackBar
          title={card?.id ?? cardId}
          subtitle={subtitle}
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
              <View style={styles.notesHeader}>
                <Text style={styles.notesHeaderText}>Notes</Text>
                {card.notes.length > 0 ? (
                  <Text style={styles.notesCount}>{card.notes.length}</Text>
                ) : null}
              </View>
            </View>
          }
          ListFooterComponent={
            <View>
              <View style={styles.noteAdd}>
                <TextInput
                  style={styles.noteInput}
                  value={noteDraft}
                  onChangeText={setNoteDraft}
                  placeholder="Add a note"
                  placeholderTextColor={colors.dim}
                  multiline
                  editable={canEdit && !busy}
                  selectionColor={colors.accent}
                  textAlignVertical="top"
                />
                <Button
                  label="Add note"
                  onPress={() => {
                    void submitNote();
                  }}
                  disabled={!canEdit || busy || !noteDraft.trim()}
                  style={styles.noteButton}
                />
              </View>
              <CardMeta
                board={board}
                card={card}
                agent={agent}
                canEdit={canEdit}
                onColumn={() => {
                  clearSheetError();
                  setPicker({ kind: 'column' });
                }}
                onPriority={() => {
                  clearSheetError();
                  setPicker({ kind: 'priority' });
                }}
                onLink={(way) => {
                  clearSheetError();
                  setLinkWay(way);
                }}
                onAgent={openAgent}
              />
        {showStart ? (
          <View style={styles.startFooter}>
            <Button
              label="Start an agent"
              variant="primary"
              onPress={startAgent}
              disabled={!canEdit}
              style={styles.startButton}
            />
          </View>
        ) : null}
            </View>
          }
          contentContainerStyle={insets}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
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
              nav.card({ card: id });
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
  notesHeader: {
    flexDirection: 'row',
    gap: spacing.x8,
    paddingHorizontal: spacing.screenEdge + spacing.x4,
    paddingTop: spacing.x12,
    paddingBottom: spacing.x12,
  },
  notesHeaderText: {
    ...typography.label,
    color: colors.text,
  },
  notesCount: {
    ...typography.body,
    color: colors.dim,
  },
  noteAdd: {
    marginHorizontal: spacing.screenEdge,
    marginBottom: spacing.x24,
    gap: spacing.x8,
  },
  noteInput: {
    minHeight: 72,
    maxHeight: 200,
    backgroundColor: colors.terminal,
    borderRadius: radii.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    paddingHorizontal: spacing.panelPadding,
    paddingVertical: spacing.x12,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
    textAlignVertical: 'top',
  },
  noteButton: {
    alignSelf: 'flex-end',
    paddingHorizontal: 14,
  },
  startFooter: {
    paddingHorizontal: spacing.screenEdge,
    paddingTop: spacing.x4,
  },
  startButton: {
    width: '100%',
    minHeight: 52,
  },
});
