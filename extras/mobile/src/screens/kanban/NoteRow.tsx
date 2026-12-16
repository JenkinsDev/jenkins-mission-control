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

export interface NoteRowProps {
  note: Note;
  first: boolean;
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
  first,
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
    <View style={[styles.note, first ? styles.first : styles.divider, last ? styles.last : null]}>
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
            <View style={styles.avatar}>
              {program ? (
                <ProgramIcon program={program} size={16} />
              ) : (
                <Text style={styles.initial}>{name.slice(0, 1).toUpperCase()}</Text>
              )}
            </View>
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
    marginHorizontal: spacing.screenEdge,
    paddingHorizontal: spacing.panelPadding,
    paddingVertical: spacing.x20,
    gap: spacing.x12,
    backgroundColor: colors.panel,
  },
  first: {
    borderTopLeftRadius: radii.panel,
    borderTopRightRadius: radii.panel,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  last: {
    borderBottomLeftRadius: radii.panel,
    borderBottomRightRadius: radii.panel,
    marginBottom: spacing.x12,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 18,
    alignItems: 'center',
  },
  initial: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.tabSelectedIcon,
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
