import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, colors, fontFamilies, radii, spacing, typography } from '../../ui/index';
import { Markdown } from './MarkdownView';
import type { Card } from './types.ts';
import { isDirty, type CardEdit } from './edit.ts';

export interface CardIntroProps {
  card: Card;
  edit: CardEdit;
  editing: boolean;
  conflict: boolean;
  busy: boolean;
  conflictReloading: boolean;
  canEdit: boolean;
  onTitle: (text: string) => void;
  onDescription: (text: string) => void;
  onCancel: () => void;
  onSave: () => void;
  onReloadConflict: () => void;
  onKeepEditing: () => void;
}

export function CardIntro({
  card,
  edit,
  editing,
  conflict,
  busy,
  conflictReloading,
  canEdit,
  onTitle,
  onDescription,
  onCancel,
  onSave,
  onReloadConflict,
  onKeepEditing,
}: CardIntroProps) {
  const dirty = isDirty(edit);
  return (
    <View style={styles.intro}>
      {editing ? (
        <>
          <TextInput
            style={styles.titleInput}
            value={edit.title}
            onChangeText={onTitle}
            placeholder="Title"
            placeholderTextColor={colors.dim}
            editable={!busy && canEdit}
            selectionColor={colors.accent}
          />
          <TextInput
            style={styles.descriptionInput}
            value={edit.description}
            onChangeText={onDescription}
            placeholder="Add a description"
            placeholderTextColor={colors.dim}
            multiline
            editable={!busy && canEdit}
            selectionColor={colors.accent}
            textAlignVertical="top"
          />
          <View style={styles.editActions}>
            <Button label="Cancel" onPress={onCancel} disabled={busy} style={styles.smallButton} />
            {dirty ? (
              <Button
                label="Save"
                variant="primary"
                onPress={onSave}
                disabled={busy || !canEdit}
                style={styles.smallButton}
              />
            ) : null}
          </View>
        </>
      ) : (
        <>
            {card.description.trim() ? (
              <Markdown
                text={card.description}
                color={colors.muted}
                size={15}
                lineHeight={22}
              />
            ) : (
              <Text style={styles.noDescription}>No description yet.</Text>
            )}
        </>
      )}
      {conflict ? (
        <View style={styles.conflict}>
          <Text style={styles.conflictText}>This card changed while you were editing.</Text>
          <View style={styles.conflictActions}>
            <Button
              label="Reload"
              onPress={onReloadConflict}
              disabled={conflictReloading || busy}
              style={styles.smallButton}
            />
            <Button
              label="Keep editing"
              onPress={onKeepEditing}
              disabled={conflictReloading || busy}
              style={styles.smallButton}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  intro: {
    paddingHorizontal: spacing.screenEdge,
    paddingTop: spacing.x8,
    paddingBottom: spacing.x24,
  },
  titleInput: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 21,
    lineHeight: 27,
    letterSpacing: -0.21,
    color: colors.text,
    backgroundColor: colors.terminal,
    borderRadius: radii.field,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    paddingHorizontal: spacing.x12,
    paddingVertical: spacing.x8,
  },
  descriptionInput: {
    minHeight: 132,
    maxHeight: 280,
    marginTop: spacing.x12,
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
  noDescription: {
    ...typography.body,
    color: colors.dim,
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.x8,
    marginTop: spacing.x12,
  },
  smallButton: {
    minHeight: 44,
    paddingHorizontal: spacing.x12,
  },
  conflict: {
    marginTop: spacing.x12,
    gap: spacing.x8,
  },
  conflictText: {
    ...typography.small,
    color: colors.blocked,
  },
  conflictActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x8,
  },
});
