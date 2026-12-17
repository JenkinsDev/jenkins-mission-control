import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Icon, ProgramIcon, Sheet, fontFamilies, rd } from '../../ui/index';
import { authorLabel, authorProgram, noteAge } from './format.ts';
import { Markdown } from './MarkdownView';
import type { Note } from './types.ts';

// A card's notes as a timeline, newest first: each note's age sits beside the track, with a dot
// on the track and the note in a card to its right. The card's creation closes the track.

const TIME_WIDTH = 50;
const TRACK_WIDTH = 18;
const DOT = 9;
const DOT_TOP = 14;

export interface NoteTimelineProps {
  notes: Note[];
  createdAt: number | null;
  now: number;
  canEdit: boolean;
  busy: boolean;
  onMenu: (note: Note) => void;
}

function Track({ first, last, quiet }: { first: boolean; last: boolean; quiet?: boolean }) {
  return (
    <View style={styles.track}>
      {first && last ? null : (
        <View style={[styles.line, first ? styles.lineFromDot : null, last ? styles.lineToDot : null]} />
      )}
      <View style={[styles.dot, quiet ? styles.dotQuiet : null]} />
    </View>
  );
}

function NoteEntry({
  note,
  first,
  last,
  now,
  canEdit,
  busy,
  onMenu,
}: {
  note: Note;
  first: boolean;
  last: boolean;
  now: number;
  canEdit: boolean;
  busy: boolean;
  onMenu: (note: Note) => void;
}) {
  const program = authorProgram(note.author);

  return (
    <View style={styles.row}>
      <Text style={styles.time} numberOfLines={1}>
        {noteAge(note.created_at, now)}
      </Text>
      <Track first={first} last={last} />
      <View style={[styles.card, last ? null : styles.cardSpaced]}>
        <View style={styles.head}>
          {program ? <ProgramIcon program={program} size={14} /> : null}
          <Text style={styles.author} numberOfLines={1}>
            {authorLabel(note.author)}
          </Text>
          {canEdit ? (
            <Pressable
              style={styles.more}
              onPress={() => onMenu(note)}
              disabled={busy}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Note actions"
            >
              <Icon name="dots" size={16} color={rd.faint} />
            </Pressable>
          ) : null}
        </View>
        <Markdown text={note.body} color={rd.muted} size={13.5} lineHeight={19} />
      </View>
    </View>
  );
}

export function NoteTimeline({
  notes,
  createdAt,
  now,
  canEdit,
  busy,
  onMenu,
}: NoteTimelineProps) {
  return (
    <View>
      {notes.map((note, index) => (
        <NoteEntry
          key={note.id}
          note={note}
          first={index === 0}
          last={false}
          now={now}
          canEdit={canEdit}
          busy={busy}
          onMenu={onMenu}
        />
      ))}
      <View style={styles.row}>
        <Text style={styles.time} numberOfLines={1}>
          {noteAge(createdAt, now)}
        </Text>
        <Track first={notes.length === 0} last quiet />
        <Text style={styles.created}>Card created</Text>
      </View>
    </View>
  );
}

/** Editing a note, in the shared sheet so it lifts above the keyboard. */
export function NoteEditSheet({
  note,
  busy,
  onCancel,
  onSave,
}: {
  note: Note;
  busy: boolean;
  onCancel: () => void;
  onSave: (id: number, body: string) => void;
}) {
  const [draft, setDraft] = useState(note.body);
  return (
    <Sheet title="Edit note" onClose={onCancel}>
      <TextInput
        style={styles.input}
        value={draft}
        onChangeText={setDraft}
        multiline
        autoFocus
        editable={!busy}
        placeholder="Note"
        placeholderTextColor={rd.faint}
        textAlignVertical="top"
      />
      <View style={styles.actions}>
        <Pressable style={styles.action} onPress={onCancel} disabled={busy} accessibilityRole="button">
          <Text style={styles.actionText}>Cancel</Text>
        </Pressable>
        <Pressable
          style={[styles.action, styles.actionMain, busy || !draft.trim() ? styles.disabled : null]}
          onPress={() => onSave(note.id, draft)}
          disabled={busy || !draft.trim()}
          accessibilityRole="button"
        >
          <Text style={[styles.actionText, styles.actionMainText]}>Save</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  time: {
    width: TIME_WIDTH,
    paddingTop: DOT_TOP - 3,
    paddingRight: 6,
    textAlign: 'right',
    fontFamily: fontFamilies.medium,
    fontSize: 11.5,
    lineHeight: 15,
    color: rd.faint,
  },
  track: {
    width: TRACK_WIDTH,
    alignItems: 'center',
  },
  line: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1.5,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  lineFromDot: {
    top: DOT_TOP + DOT / 2,
  },
  lineToDot: {
    bottom: undefined,
    height: DOT_TOP + DOT / 2,
  },
  dot: {
    marginTop: DOT_TOP,
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: rd.read,
    borderWidth: 2,
    borderColor: '#0d0e18',
  },
  dotQuiet: {
    backgroundColor: rd.idle,
  },
  card: {
    flex: 1,
    minWidth: 0,
    marginLeft: 6,
    paddingHorizontal: 12,
    paddingTop: 9,
    paddingBottom: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  cardSpaced: {
    marginBottom: 10,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  author: {
    flex: 1,
    minWidth: 0,
    fontFamily: fontFamilies.semiBold,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.text,
  },
  more: {
    marginVertical: -4,
  },
  created: {
    flex: 1,
    marginLeft: 6,
    paddingTop: DOT_TOP - 3,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 15,
    color: rd.faint,
  },
  input: {
    minHeight: 140,
    maxHeight: 280,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 21,
    color: rd.text,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 12,
  },
  action: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionMain: {
    backgroundColor: '#e9e7f3',
  },
  actionText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13.5,
    lineHeight: 17,
    color: rd.text,
  },
  actionMainText: {
    color: '#11121c',
  },
  disabled: {
    opacity: 0.5,
  },
});
