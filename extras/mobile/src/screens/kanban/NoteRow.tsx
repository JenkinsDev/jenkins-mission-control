import { memo, useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import {
  Button,
  IconButton,
  ProgramIcon,
  colors,
  fontFamilies,
  radii,
  spacing,
  typography,
} from '../../ui/index';
import { authorLabel, authorProgram, noteAge } from './format.ts';
import { Markdown } from './MarkdownView';
import type { Note } from './types.ts';

/** How far the history's text sits from the left edge of its rail. */
export const RAIL = 24;

/** The line down the left of the history, and the dot beside each entry. */
export const railStyles = StyleSheet.create({
  rail: {
    position: 'absolute',
    left: spacing.screenEdge + 3,
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: colors.sheetBorder,
  },
  dot: {
    position: 'absolute',
    left: spacing.screenEdge,
    top: 6,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.accentLine,
  },
});

export interface NoteRowProps {
  note: Note;
  last: boolean;
  editing: boolean;
  canEdit: boolean;
  busy: boolean;
  now: number;
  onMenu: (note: Note) => void;
  onCancel: () => void;
  onSave: (id: number, body: string) => void;
}

export const NoteRow = memo(function NoteRow({
  note,
  last,
  editing,
  canEdit,
  busy,
  now,
  onMenu,
  onCancel,
  onSave,
}: NoteRowProps) {
  const [draft, setDraft] = useState(note.body);
  const name = authorLabel(note.author);
  const program = authorProgram(note.author);

  useEffect(() => {
    if (editing) setDraft(note.body);
    // Draft resets only when editing starts, not when the card refreshes.
  }, [editing, note.id]);

  return (
    <View style={styles.note}>
      <View style={[railStyles.rail, last ? styles.railEnd : null]} />
      <View style={[railStyles.dot, canEdit && !editing ? styles.dotByMenu : null]} />
      {editing ? (
        <>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            multiline
            editable={!busy && canEdit}
            placeholder="Note"
            placeholderTextColor={colors.dim}
            selectionColor={colors.accent}
          />
          <View style={styles.editActions}>
            <Button label="Cancel" onPress={onCancel} disabled={busy} style={styles.smallButton} />
            <Button
              label="Save"
              variant="primary"
              onPress={() => onSave(note.id, draft)}
              disabled={busy || !draft.trim()}
              style={styles.smallButton}
            />
          </View>
        </>
      ) : (
        <>
          <View style={styles.head}>
            {program ? <ProgramIcon program={program} size={16} /> : null}
            <Text style={styles.author} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.age}>{noteAge(note.created_at, now)}</Text>
            {canEdit ? (
              <IconButton
                icon="dots"
                label="Note actions"
                color={colors.dim}
                onPress={() => onMenu(note)}
                disabled={busy}
                style={styles.menu}
              />
            ) : null}
          </View>
          <Markdown text={note.body} color={colors.text} size={15} lineHeight={23} />
        </>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  note: {
    paddingLeft: spacing.screenEdge + RAIL,
    paddingRight: spacing.screenEdge,
    paddingBottom: spacing.x24,
    gap: spacing.x4,
  },
  // The menu button makes the author's line taller.
  dotByMenu: {
    top: 11,
  },
  railEnd: {
    bottom: spacing.x24,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  author: {
    ...typography.smallMedium,
    flex: 1,
    minWidth: 0,
  },
  age: {
    ...typography.small,
    color: colors.dim,
  },
  // A full touch target that doesn't make the line taller.
  menu: {
    marginVertical: -8,
    marginRight: -14,
    marginLeft: -8,
  },
  input: {
    minHeight: 96,
    maxHeight: 220,
    backgroundColor: colors.terminal,
    borderRadius: radii.field,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    paddingHorizontal: spacing.x12,
    paddingVertical: spacing.x8,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
    textAlignVertical: 'top',
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.x8,
  },
  smallButton: {
    minHeight: 44,
    paddingHorizontal: spacing.x12,
  },
});
