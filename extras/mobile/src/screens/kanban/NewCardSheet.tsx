import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Field, Sheet, colors, fontFamilies, radii, spacing, typography } from '../../ui/index';
import type { BoardColumn } from './types.ts';

export interface NewCardSheetProps {
  columns: readonly BoardColumn[];
  initialColumnId: number | null;
  onSubmit: (title: string, columnId: number) => void;
  onClose: () => void;
  busy: boolean;
  error: string | null;
}

export function NewCardSheet({
  columns,
  initialColumnId,
  onSubmit,
  onClose,
  busy,
  error,
}: NewCardSheetProps) {
  const initial =
    columns.find((column) => column.id === initialColumnId)?.id ?? columns[0]?.id ?? -1;
  const [columnId, setColumnId] = useState(initial);
  const [title, setTitle] = useState('');

  return (
    <Sheet title="New card" onClose={onClose}>
      <Field
        label="Title"
        value={title}
        onChangeText={setTitle}
        placeholder="Card title"
        editable={!busy}
      />
      <Text style={styles.label}>Column</Text>
      <View style={styles.picks}>
        {columns.map((column) => {
          const selected = column.id === columnId;
          return (
            <Pressable
              key={column.id}
              style={({ pressed }) => [
                styles.pick,
                selected ? styles.pickSelected : null,
                pressed && !busy ? styles.pressed : null,
                busy ? styles.disabled : null,
              ]}
              onPress={() => setColumnId(column.id)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text style={[styles.pickText, selected ? styles.pickTextSelected : null]}>
                {column.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        label="Add card"
        variant="primary"
        onPress={() => onSubmit(title.trim(), columnId)}
        disabled={busy || !title.trim() || columnId < 0}
        style={styles.submit}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  label: {
    ...typography.small,
    color: colors.muted,
    marginTop: spacing.x16,
    marginBottom: 7,
  },
  picks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x8,
  },
  pick: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radii.field,
    backgroundColor: colors.slotBackground,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickSelected: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(167,139,250,0.14)',
  },
  pressed: {
    opacity: 0.75,
  },
  disabled: {
    opacity: 0.5,
  },
  pickText: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
  },
  pickTextSelected: {
    fontFamily: fontFamilies.medium,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
    marginTop: spacing.x12,
  },
  submit: {
    marginTop: spacing.x16,
    minHeight: 48,
    marginBottom: spacing.x12,
  },
});
