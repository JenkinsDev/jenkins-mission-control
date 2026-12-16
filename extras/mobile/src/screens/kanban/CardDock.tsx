import { StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, colors, fontFamilies, minTouch, spacing, useKeyboardHeight } from '../../ui/index';

export interface CardDockProps {
  draft: string;
  busy: boolean;
  canEdit: boolean;
  canStart: boolean;
  onDraft: (text: string) => void;
  onAdd: () => void;
  onStart: () => void;
}

/** Stays at the bottom of the card. The button adds the note once there is one to add. */
export function CardDock({ draft, busy, canEdit, canStart, onDraft, onAdd, onStart }: CardDockProps) {
  const safe = useSafeAreaInsets();
  const typing = useKeyboardHeight() > 0;
  const adding = typing || draft.trim().length > 0 || !canStart;
  return (
    <View style={[styles.dock, { paddingBottom: spacing.x8 + (typing ? 0 : safe.bottom) }]}>
      <TextInput
        style={styles.input}
        value={draft}
        onChangeText={onDraft}
        placeholder="Write a note"
        placeholderTextColor={colors.dim}
        multiline
        editable={canEdit && !busy}
        selectionColor={colors.accent}
      />
      <Button
        label={adding ? 'Add note' : 'Start an agent'}
        variant="primary"
        onPress={adding ? onAdd : onStart}
        disabled={!canEdit || (adding && (busy || !draft.trim()))}
        style={styles.button}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.x12,
    paddingTop: spacing.x8,
    paddingHorizontal: spacing.screenEdge,
    backgroundColor: colors.dock,
    borderTopWidth: 1,
    borderTopColor: colors.panelBorder,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: minTouch,
    maxHeight: 140,
    paddingHorizontal: 0,
    paddingVertical: 12,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  button: {
    paddingHorizontal: 14,
  },
});
