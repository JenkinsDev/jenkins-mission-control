import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Field, Sheet, colors, fontFamilies, radii, spacing, typography } from '../../ui/index';
import {
  LINK_KINDS,
  findCardTitle,
  linkChoices,
  linksOfKind,
  otherEnd,
} from './model.ts';
import type { Board, Card, LinkKind } from './types.ts';

export interface LinkSheetProps {
  way: LinkKind;
  card: Card;
  board: Board | null;
  onAdd: (way: LinkKind, otherId: string) => void;
  onRemove: (linkId: number) => void;
  onOpenCard: (id: string) => void;
  onClose: () => void;
  busy: boolean;
  error: string | null;
}

export function LinkSheet({
  way,
  card,
  board,
  onAdd,
  onRemove,
  onOpenCard,
  onClose,
  busy,
  error,
}: LinkSheetProps) {
  const [query, setQuery] = useState('');
  const existing = linksOfKind(card, way);
  const choices = linkChoices(board, card, query);
  const kindLabel = LINK_KINDS.find((item) => item.key === way.key)?.label ?? way.label;

  return (
    <Sheet title={kindLabel} onClose={onClose}>
      {existing.length ? (
        <View style={styles.panel}>
          {existing.map((link, index) => {
            const id = otherEnd(link, card.id);
            return (
              <View key={link.id} style={[styles.linkRow, index > 0 ? styles.divider : null]}>
                <Pressable
                  style={styles.linkMain}
                  onPress={() => onOpenCard(id)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${id}`}
                >
                  <Text style={styles.id}>{id}</Text>
                  <Text style={styles.title} numberOfLines={1}>
                    {board ? findCardTitle(board, id) || 'Card' : 'Card'}
                  </Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.remove, pressed ? styles.pressed : null]}
                  onPress={() => onRemove(link.id)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove link to ${id}`}
                >
                  <Text style={styles.removeText}>Remove</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={styles.none}>No links yet.</Text>
      )}
      <Field
        label="Add a link"
        value={query}
        onChangeText={setQuery}
        placeholder="Find a card"
        editable={!busy}
      />
      <View style={styles.choices}>
        {choices.map((candidate) => (
          <Pressable
            key={candidate.id}
            style={({ pressed }) => [styles.choice, pressed && !busy ? styles.pressed : null]}
            onPress={() => onAdd(way, candidate.id)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`Link ${candidate.id} ${candidate.title}`}
          >
            <Text style={styles.id}>{candidate.id}</Text>
            <Text style={styles.title} numberOfLines={1}>
              {candidate.title}
            </Text>
          </Pressable>
        ))}
        {choices.length === 0 ? <Text style={styles.none}>No cards found</Text> : null}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button label="Close" onPress={onClose} disabled={busy} style={styles.close} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    borderRadius: radii.panel,
    overflow: 'hidden',
    marginBottom: spacing.x12,
  },
  linkRow: {
    minHeight: 48,
    paddingLeft: spacing.panelPadding,
    paddingRight: spacing.x8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  linkMain: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  id: {
    ...typography.small,
    color: colors.dim,
  },
  title: {
    flex: 1,
    minWidth: 0,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },
  remove: {
    minHeight: 44,
    paddingHorizontal: spacing.x12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: {
    ...typography.small,
    color: colors.blocked,
  },
  pressed: {
    opacity: 0.7,
  },
  none: {
    ...typography.small,
    color: colors.dim,
    marginBottom: spacing.x8,
  },
  choices: {
    marginTop: spacing.x8,
    gap: 4,
  },
  choice: {
    minHeight: 44,
    paddingHorizontal: spacing.x12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    borderRadius: radii.field,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
    marginTop: spacing.x8,
  },
  close: {
    marginTop: spacing.x12,
    marginBottom: spacing.x12,
  },
});
