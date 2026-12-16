import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Icon, Sheet, colors, fontFamilies, radii, spacing, typography } from '../../ui/index';
import type { BoardColumn } from './types.ts';

export interface ColumnsSheetProps {
  columns: readonly BoardColumn[];
  onSelect: (column: BoardColumn) => void;
  onAdd: () => void;
  onClose: () => void;
}

export function ColumnsSheet({ columns, onSelect, onAdd, onClose }: ColumnsSheetProps) {
  return (
    <Sheet title="Columns" onClose={onClose}>
      <View style={styles.panel}>
        {columns.map((column, index) => (
          <Pressable
            key={column.id}
            style={({ pressed }) => [
              styles.row,
              index > 0 ? styles.divider : null,
              pressed ? styles.pressed : null,
            ]}
            onPress={() => onSelect(column)}
            accessibilityRole="button"
            accessibilityLabel={column.name}
          >
            <View style={styles.body}>
              <Text style={styles.name}>{column.name}</Text>
              <Text style={styles.detail}>
                {column.cards.length} {column.cards.length === 1 ? 'card' : 'cards'}
                {column.done ? ' · Done column' : ''}
              </Text>
            </View>
            <Icon name="ch" size={16} color={colors.dim} />
          </Pressable>
        ))}
      </View>
      <Button label="Add column" icon="plus" onPress={onAdd} style={styles.button} />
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
  row: {
    minHeight: 48,
    paddingHorizontal: spacing.panelPadding,
    paddingVertical: spacing.x12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x8,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  pressed: {
    backgroundColor: colors.raised,
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },
  detail: {
    ...typography.small,
    color: colors.dim,
    marginTop: 2,
  },
  button: {
    marginBottom: spacing.x12,
  },
});
