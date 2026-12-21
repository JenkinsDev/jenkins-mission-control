import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import type { Terminal } from '../../core/protocol.ts';
import { Confirm, Icon, Sheet, curves, fontFamilies, rd } from '../../ui/index';
import { useCountOverlay } from '../../ui/page';
import { useSheetDrag } from '../../ui/useSheetDrag';
import { cardAgent, type CardAgent } from './agent.ts';
import { useCardExtras } from './CardExtras';
import { CardFeaturesSheet } from './CardFeaturesSheet';
import { FeatureRow, SheetButton } from './FeatureParts';
import { featuresOfCard } from './features.ts';
import type { BoardModel } from './graph.ts';
import { Markdown } from './MarkdownView';
import { NoteEditSheet, NoteTimeline } from './NoteTimeline';
import { holdsUp, priorityLabel, waitingOn } from './model.ts';
import { StatusDot } from './StatusDot';
import type { Board, CardSummary, Feature, Note, Priority } from './types.ts';
import { useCardData } from './useCardData';
import { useNow } from './useNow';

// A card, full screen. It slides up over everything, and pulling its top bar down closes it.
// The rows follow the card sheet from the mock; the full description, the notes and editing
// are added below them.

const cssEase = [0.25, 0.1, 0.25, 1] as const;
const PRIORITY_ORDER: readonly Priority[] = ['urgent', 'high', 'normal', 'low'];
const BACKGROUND = '#0d0e18';

function Crow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.crow}>
      <Text style={styles.cl}>{label}</Text>
      {children}
    </View>
  );
}

function Segments({
  items,
}: {
  items: { key: string; label: string; active: boolean; onPress: () => void }[];
}) {
  return (
    <View style={styles.seg}>
      {items.map((item) => (
        <Pressable
          key={item.key}
          style={[styles.segButton, item.active ? styles.segButtonOn : null]}
          onPress={item.onPress}
          accessibilityRole="button"
          accessibilityLabel={item.label}
          accessibilityState={{ selected: item.active }}
        >
          <Text style={styles.segButtonText}>{item.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Chip({ id, onPress }: { id: string; onPress: () => void }) {
  return (
    <Pressable style={styles.chip} onPress={onPress} accessibilityRole="button" accessibilityLabel={id}>
      <Text style={styles.chipText}>{id}</Text>
    </Pressable>
  );
}

function BarButton({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon?: 'back' | 'edit' | 'dots';
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      style={[icon ? styles.barIcon : styles.barText, disabled ? styles.disabled : null]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
    >
      {icon ? (
        <View style={icon === 'back' ? styles.down : null}>
          <Icon name={icon} size={18} color={rd.text} />
        </View>
      ) : (
        <Text style={styles.barTextLabel}>{label}</Text>
      )}
    </Pressable>
  );
}

export interface CardOverlayProps {
  card: CardSummary;
  board: Board;
  machineId: string;
  model: BoardModel;
  terminals: Map<string, Terminal>;
  online: boolean;
  busy: boolean;
  onClose: () => void;
  onOpenDependency: (cardId: string) => void;
  onMove: (card: CardSummary, columnId: number) => void;
  onPriority: (card: CardSummary, priority: Priority) => void;
  onOpenAgent: (card: CardSummary, agent: CardAgent) => void;
  /** The board's features, or null when the machine's kanban server has none. */
  features: readonly Feature[] | null;
  onPickFeature: (slug: string) => void;
  onSetFeatures: (card: CardSummary, features: string[]) => Promise<string | null>;
  onCreateFeature: (card: CardSummary, slug: string, title: string) => Promise<string | null>;
}

export function CardOverlay({
  card,
  board,
  machineId,
  model,
  terminals,
  online,
  busy,
  onClose,
  onOpenDependency,
  onMove,
  onPriority,
  onOpenAgent,
  features,
  onPickFeature,
  onSetFeatures,
  onCreateFeature,
}: CardOverlayProps) {
  useCountOverlay(true);
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const now = useNow();
  const data = useCardData(card.id, machineId);
  const detail = data.card;
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [noteMenu, setNoteMenu] = useState<Note | null>(null);
  const [confirmNoteDelete, setConfirmNoteDelete] = useState<Note | null>(null);
  const [pickingFeatures, setPickingFeatures] = useState(false);

  const slide = useSharedValue(screenHeight);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    slide.value = withTiming(0, { duration: 420, easing: Easing.bezier(...curves.spring) });
  }, [slide]);

  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    slide.value = withTiming(
      screenHeight,
      { duration: 360, easing: Easing.bezier(...cssEase) },
      (finished) => {
        'worklet';
        if (finished) scheduleOnRN(onClose);
      },
    );
  }, [closing, onClose, screenHeight, slide]);

  const restore = useCallback(() => {
    slide.value = withTiming(0, { duration: 260, easing: Easing.bezier(...cssEase) });
  }, [slide]);
  const dragHandlers = useSheetDrag(
    (dy) => {
      slide.value = dy;
    },
    requestClose,
    restore,
  );

  // Only while the pages are on screen: with the agent's chat pushed on top, Back belongs to it.
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (menuOpen) setMenuOpen(false);
      else if (data.editing) data.cancelEditing();
      else requestClose();
      return true;
    });
    return () => subscription.remove();
  }, [data, focused, menuOpen, requestClose]);

  const slideStyle = useAnimatedStyle(() => ({ transform: [{ translateY: slide.value }] }));

  const agent = cardAgent(card.agent, terminals);
  const waiting = waitingOn(model, card.id);
  const held = holdsUp(model, card.id);
  const notes = useMemo(
    () => [...(detail?.notes ?? [])].sort((a, b) => b.created_at - a.created_at || b.id - a.id),
    [detail],
  );
  const description = detail?.description?.trim() ?? '';
  const editingNote = notes.find((note) => note.id === data.editingNoteId) ?? null;
  const canEdit = online && data.canEdit;
  const editing = data.editing && data.edit !== null;
  const extras = useCardExtras({
    card: detail,
    canEdit,
    busy: data.busy,
    error: data.actionError,
    now,
    onClearError: data.clearActionError,
    onAddItem: data.addItem,
    onSetItemState: data.setItemState,
    onRemoveItem: data.removeItem,
  });

  const archive = useCallback(async () => {
    setMenuOpen(false);
    if (await data.archiveCard()) requestClose();
  }, [data, requestClose]);

  const remove = useCallback(async () => {
    setConfirmDelete(false);
    if (await data.deleteCard()) requestClose();
  }, [data, requestClose]);

  return (
    <Animated.View style={[styles.root, slideStyle]}>
      <View style={[styles.bar, { paddingTop: insets.top + 6 }]} {...dragHandlers}>
        <BarButton label="Close card" icon="back" onPress={requestClose} />
        <Text style={styles.cdh} numberOfLines={1}>
          {`${card.id} · ${board.project.name}`}
        </Text>
        {editing ? (
          <>
            <BarButton label="Cancel" onPress={data.cancelEditing} />
            <BarButton label="Save" onPress={() => void data.saveCard()} disabled={data.busy} />
          </>
        ) : (
          <>
            <BarButton label="Edit card" icon="edit" onPress={data.startEditing} disabled={!canEdit} />
            <BarButton label="More" icon="dots" onPress={() => setMenuOpen((open) => !open)} />
          </>
        )}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: 26 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {data.actionError ? <Text style={styles.error}>{data.actionError}</Text> : null}

        {editing ? (
          <TextInput
            style={[styles.ct, styles.input]}
            value={data.edit?.title ?? ''}
            onChangeText={data.setTitle}
            placeholder="Title"
            placeholderTextColor={rd.faint}
            multiline
          />
        ) : (
          <Text style={styles.ct}>{detail?.title ?? card.title}</Text>
        )}

        {extras.top}

        <Crow label="Column">
          <Segments
            items={board.columns.map((column) => ({
              key: String(column.id),
              label: column.name,
              active: column.id === card.column_id,
              onPress: () => {
                if (!online || busy || column.id === card.column_id) return;
                onMove(card, column.id);
              },
            }))}
          />
        </Crow>

        <Crow label="Priority">
          <Segments
            items={PRIORITY_ORDER.map((priority) => ({
              key: priority,
              label: priorityLabel(priority),
              active: card.priority === priority,
              onPress: () => {
                if (!online || busy || card.priority === priority) return;
                onPriority(card, priority);
              },
            }))}
          />
        </Crow>

        {features ? (
          <Crow label="Features">
            {featuresOfCard(card, features).map((feature) => (
              <FeatureRow
                key={feature.id}
                feature={feature}
                now={now}
                onPress={() => {
                  onPickFeature(feature.slug);
                  requestClose();
                }}
              />
            ))}
            {card.features?.length ? null : (
              <Text style={[styles.cmsg, styles.cmsgStandalone]}>Not in a feature.</Text>
            )}
            <SheetButton
              label="Change features"
              disabled={!online}
              onPress={() => setPickingFeatures(true)}
            />
          </Crow>
        ) : null}

        <Crow label="Agent">
          {agent ? (
            <Pressable
              style={styles.cag}
              onPress={agent.live ? () => onOpenAgent(card, agent) : undefined}
              disabled={!agent.live}
              accessibilityRole="button"
              accessibilityLabel={agent.live ? `Open ${agent.title}` : agent.title}
            >
              <StatusDot status={agent.status} style={styles.cagDot} />
              <View style={styles.cagBody}>
                <Text style={styles.cagTitle}>{agent.title}</Text>
                {agent.message ? <Text style={styles.cmsg}>{agent.message}</Text> : null}
              </View>
              {agent.live ? (
                <View style={styles.chev}>
                  <Icon name="ch" size={16} color={rd.dim} />
                </View>
              ) : null}
            </Pressable>
          ) : (
            <Text style={[styles.cmsg, styles.cmsgStandalone]}>Not assigned</Text>
          )}
        </Crow>

        {waiting.length ? (
          <Crow label="Waiting on">
            <View style={styles.held}>
              {waiting.map((id) => (
                <Chip key={id} id={id} onPress={() => onOpenDependency(id)} />
              ))}
            </View>
          </Crow>
        ) : null}

        {held.length ? (
          <Crow label="Holds up">
            <View style={styles.held}>
              {held.map((id) => (
                <Chip key={id} id={id} onPress={() => onOpenDependency(id)} />
              ))}
            </View>
          </Crow>
        ) : null}

        <Crow label="Description">
          {editing ? (
            <TextInput
              style={[styles.body, styles.input, styles.descriptionInput]}
              value={data.edit?.description ?? ''}
              onChangeText={data.setDescription}
              placeholder="Description"
              placeholderTextColor={rd.faint}
              multiline
              textAlignVertical="top"
            />
          ) : description ? (
            <Markdown text={description} color={rd.muted} size={13.5} lineHeight={19} />
          ) : (
            <Text style={[styles.cmsg, styles.cmsgStandalone]}>No description</Text>
          )}
        </Crow>

        <Crow label={notes.length === 1 ? '1 note' : `${notes.length} notes`}>
          {canEdit ? (
            <View style={styles.composer}>
              <TextInput
                style={[styles.body, styles.input, styles.noteInput]}
                value={data.noteDraft}
                onChangeText={data.setNoteDraft}
                placeholder="Add a note"
                placeholderTextColor={rd.faint}
                multiline
              />
              {data.noteDraft.trim() ? (
                <Pressable
                  style={[styles.send, data.busy ? styles.disabled : null]}
                  onPress={() => void data.submitNote()}
                  disabled={data.busy}
                  accessibilityRole="button"
                  accessibilityLabel="Add note"
                >
                  <Text style={styles.sendText}>Add note</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          <NoteTimeline
            notes={notes}
            createdAt={detail?.created_at ?? null}
            now={now}
            canEdit={canEdit}
            busy={data.busy}
            onMenu={setNoteMenu}
          />
        </Crow>
        {extras.historyRow}
      </ScrollView>

      {menuOpen ? (
        <>
          <Animated.View style={styles.menuDim} entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} accessibilityLabel="Close menu" />
          </Animated.View>
          <Animated.View
            style={[styles.menu, { top: insets.top + 58 }]}
            entering={FadeIn.duration(180)}
            exiting={FadeOut.duration(140)}
          >
            <Pressable
              style={[styles.menuRow, !canEdit ? styles.disabled : null]}
              onPress={() => void archive()}
              disabled={!canEdit}
              accessibilityRole="button"
            >
              <Text style={styles.menuText}>Archive card</Text>
            </Pressable>
            <Pressable
              style={[styles.menuRow, !canEdit ? styles.disabled : null]}
              onPress={() => {
                setMenuOpen(false);
                setConfirmDelete(true);
              }}
              disabled={!canEdit}
              accessibilityRole="button"
            >
              <Text style={[styles.menuText, styles.menuDanger]}>Delete card</Text>
            </Pressable>
          </Animated.View>
        </>
      ) : null}

      {editingNote ? (
        <NoteEditSheet
          key={editingNote.id}
          note={editingNote}
          busy={data.busy}
          onCancel={() => data.setEditingNoteId(null)}
          onSave={(id, body) => void data.saveNote(id, body)}
        />
      ) : null}

      {pickingFeatures && features ? (
        <CardFeaturesSheet
          card={card}
          projectName={board.project.name}
          features={features}
          online={online}
          busy={busy}
          now={now}
          onSet={(slugs) => onSetFeatures(card, slugs)}
          onCreate={(slug, title) => onCreateFeature(card, slug, title)}
          onClose={() => setPickingFeatures(false)}
        />
      ) : null}

      {noteMenu ? (
        <Sheet onClose={() => setNoteMenu(null)}>
          <Pressable
            style={styles.sheetRow}
            onPress={() => {
              data.setEditingNoteId(noteMenu.id);
              setNoteMenu(null);
            }}
            accessibilityRole="button"
          >
            <Text style={styles.menuText}>Edit note</Text>
          </Pressable>
          <Pressable
            style={styles.sheetRow}
            onPress={() => {
              setConfirmNoteDelete(noteMenu);
              setNoteMenu(null);
            }}
            accessibilityRole="button"
          >
            <Text style={[styles.menuText, styles.menuDanger]}>Delete note</Text>
          </Pressable>
        </Sheet>
      ) : null}

      <Confirm
        visible={confirmNoteDelete !== null}
        title="Delete this note?"
        message="It is removed from the card for good."
        confirmLabel="Delete"
        onConfirm={() => {
          if (confirmNoteDelete) void data.deleteNote(confirmNoteDelete.id);
          setConfirmNoteDelete(null);
        }}
        onCancel={() => setConfirmNoteDelete(null)}
      />

      <Confirm
        visible={confirmDelete}
        title={`Delete ${card.id}?`}
        message="The card and its notes are removed for good. Archive it instead to keep them."
        confirmLabel="Delete"
        onConfirm={() => void remove()}
        onCancel={() => setConfirmDelete(false)}
      />

      {extras.sheets}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 25,
    backgroundColor: BACKGROUND,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  barIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: rd.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  down: {
    transform: [{ rotate: '-90deg' }],
  },
  barText: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: rd.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barTextLabel: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 14,
    lineHeight: 18,
    color: rd.text,
  },
  disabled: {
    opacity: 0.5,
  },
  cdh: {
    flex: 1,
    minWidth: 0,
    textAlign: 'center',
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 6,
  },
  error: {
    marginBottom: 8,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: rd.needs,
  },
  ct: {
    marginBottom: 10,
    fontFamily: fontFamilies.semiBold,
    fontSize: 20,
    lineHeight: 26,
    color: rd.text,
  },
  input: {
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  body: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: rd.text,
  },
  descriptionInput: {
    minHeight: 140,
  },
  crow: {
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  cl: {
    marginBottom: 8,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  seg: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  segButton: {
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segButtonOn: {
    borderColor: 'rgba(255,255,255,0.55)',
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  segButtonText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13.5,
    lineHeight: 17,
    color: rd.text,
  },
  cag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.055)',
  },
  cagDot: {
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  cagBody: {
    flex: 1,
    minWidth: 0,
  },
  cagTitle: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 19,
    color: rd.text,
  },
  chev: {
    opacity: 0.8,
  },
  cmsg: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  cmsgStandalone: {
    marginTop: 0,
  },
  held: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  chip: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 7,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  chipText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: rd.muted,
  },
  composer: {
    marginBottom: 8,
  },
  noteInput: {
    minHeight: 44,
  },
  send: {
    marginTop: 8,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#e9e7f3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 14,
    lineHeight: 18,
    color: '#11121c',
  },
  note: {
    marginTop: 6,
    padding: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.045)',
  },
  noteHead: {
    marginBottom: 4,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  noteAuthor: {
    fontFamily: fontFamilies.semiBold,
    color: rd.muted,
  },
  menuDim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5,6,12,0.45)',
  },
  menu: {
    position: 'absolute',
    right: 12,
    width: 220,
    padding: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: '#1b1c2b',
    elevation: 24,
  },
  menuRow: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  menuText: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 20,
    color: rd.text,
  },
  sheetRow: {
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  menuDanger: {
    color: rd.needs,
  },
});
