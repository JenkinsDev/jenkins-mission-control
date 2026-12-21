import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import {
  Icon,
  IconButton,
  Sheet,
  colors,
  fontFamilies,
  rd,
  spacing,
  typography,
} from '../../ui/index';
import { SheetLinkRow } from './HistorySheet';
import {
  CHECKLIST_TITLE,
  HISTORY_TITLE,
  ITEM_KIND_CHOICES,
  checklistCount,
  eventCountText,
  itemCount,
  itemKindLabel,
  itemStatusText,
} from './items.ts';
import type { Item, ItemKind, ItemState } from './types.ts';

// The card's checklist in a bottom sheet: one row per item and an add row with
// a choice of To-do, Check or Your check.

function MinusGlyph() {
  return (
    <Svg
      width={15}
      height={15}
      viewBox="0 0 24 24"
      fill="none"
      stroke={rd.dim}
      strokeWidth={2.6}
      strokeLinecap="round"
    >
      <Path d="M6 12h12" />
    </Svg>
  );
}

export interface ChecklistSheetProps {
  items: readonly Item[];
  canEdit: boolean;
  busy: boolean;
  error: string | null;
  historyCount: number;
  showHistory: boolean;
  onClose: () => void;
  onAdd: (text: string, kind: ItemKind) => Promise<boolean>;
  onState: (id: number, state: ItemState) => Promise<boolean>;
  onMenu: (item: Item) => void;
  onHistory: () => void;
}

export function ChecklistSheet({
  items,
  canEdit,
  busy,
  error,
  historyCount,
  showHistory,
  onClose,
  onAdd,
  onState,
  onMenu,
  onHistory,
}: ChecklistSheetProps) {
  const [draft, setDraft] = useState('');
  const [kind, setKind] = useState<ItemKind>('todo');
  const [focused, setFocused] = useState(false);
  const countText = checklistCount(itemCount(items));
  const disabled = !canEdit || busy;

  const submit = () => {
    const text = draft.trim();
    if (!text || disabled) return;
    void onAdd(text, kind).then((ok) => {
      if (ok) setDraft('');
    });
  };

  const tick = (item: Item) => {
    if (disabled) return;
    void onState(item.id, item.state === 'open' ? 'done' : 'open');
  };

  return (
    <Sheet onClose={onClose}>
      <Text style={styles.title}>{CHECKLIST_TITLE}</Text>
      {countText ? <Text style={styles.sub}>{countText}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View>
        {items.map((item, index) => {
          const label = itemKindLabel(item.kind);
          const status = itemStatusText(item);
          const closed = item.state !== 'open';
          return (
            <View key={item.id} style={[styles.item, index > 0 ? styles.itemDivider : null]}>
              <Pressable
                style={({ pressed }) => [
                  styles.tick,
                  disabled ? styles.off : pressed ? styles.pressed : null,
                ]}
                onPress={() => tick(item)}
                disabled={disabled}
                accessibilityRole="checkbox"
                accessibilityLabel={
                  item.state === 'open' ? `Tick ${item.text}` : `Reopen ${item.text}`
                }
                accessibilityState={{ checked: item.state === 'done', disabled }}
              >
                <View
                  style={[
                    styles.box,
                    item.state === 'done'
                      ? styles.boxDone
                      : item.state === 'skipped'
                        ? styles.boxSkipped
                        : null,
                  ]}
                >
                  {item.state === 'done' ? (
                    <Icon name="check" size={15} color="#11121c" />
                  ) : null}
                  {item.state === 'skipped' ? <MinusGlyph /> : null}
                </View>
              </Pressable>
              <View style={styles.itemBody}>
                {label ? <Text style={styles.itemKind}>{label}</Text> : null}
                <Text style={[styles.itemText, closed ? styles.itemTextClosed : null]}>
                  {item.text}
                </Text>
                {status ? <Text style={styles.itemStatus}>{status}</Text> : null}
              </View>
              {canEdit ? (
                <IconButton
                  icon="dots"
                  label="Item actions"
                  color={rd.dim}
                  onPress={() => onMenu(item)}
                  disabled={busy}
                  style={styles.itemMenu}
                />
              ) : null}
            </View>
          );
        })}
      </View>
      <View style={styles.addRow}>
        <TextInput
          style={[styles.addInput, focused ? styles.addInputFocused : null]}
          value={draft}
          onChangeText={setDraft}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={submit}
          editable={!disabled}
          placeholder="Add an item"
          placeholderTextColor={rd.faint}
          returnKeyType="done"
          selectionColor={colors.accent}
        />
        <Pressable
          style={({ pressed }) => [
            styles.addButton,
            !draft.trim() || disabled ? styles.addButtonOff : null,
            pressed ? styles.pressed : null,
          ]}
          onPress={submit}
          disabled={!draft.trim() || disabled}
          accessibilityRole="button"
          accessibilityLabel="Add"
          accessibilityState={{ disabled: !draft.trim() || disabled }}
        >
          <Icon name="plus" size={15} color={rd.text} />
          <Text style={styles.addButtonText}>Add</Text>
        </Pressable>
      </View>
      <View style={styles.kinds}>
        {ITEM_KIND_CHOICES.map((choice) => {
          const selected = choice.value === kind;
          return (
            <Pressable
              key={choice.value}
              style={({ pressed }) => [
                styles.kind,
                selected ? styles.kindOn : null,
                disabled ? styles.off : pressed ? styles.pressed : null,
              ]}
              onPress={() => setKind(choice.value)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityLabel={choice.label}
              accessibilityState={{ selected, disabled }}
            >
              <Text style={styles.kindText}>{choice.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {showHistory ? (
        <SheetLinkRow
          label={HISTORY_TITLE}
          sub={eventCountText(historyCount)}
          onPress={onHistory}
        />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 20,
    lineHeight: 26,
    color: rd.text,
  },
  sub: {
    marginTop: 2,
    marginBottom: 6,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
    marginBottom: spacing.x8,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
    minHeight: 44,
    paddingVertical: 4,
  },
  itemDivider: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  tick: {
    width: 44,
    height: 44,
    marginVertical: -4,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxDone: {
    backgroundColor: rd.done,
    borderColor: rd.done,
  },
  boxSkipped: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderColor: 'rgba(255,255,255,0.18)',
  },
  itemBody: {
    flex: 1,
    minWidth: 0,
    paddingTop: 6,
  },
  itemKind: {
    marginBottom: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  itemText: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: rd.text,
  },
  itemTextClosed: {
    color: rd.muted,
  },
  itemStatus: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  itemMenu: {
    marginVertical: -4,
    marginRight: -8,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  addInput: {
    flex: 1,
    minWidth: 0,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    color: rd.text,
  },
  addInputFocused: {
    borderColor: 'rgba(255,255,255,0.45)',
  },
  addButton: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flexShrink: 0,
  },
  addButtonOff: {
    opacity: 0.45,
  },
  addButtonText: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 19,
    color: rd.text,
  },
  kinds: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  kind: {
    minHeight: 44,
    paddingHorizontal: 13,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kindOn: {
    borderColor: 'rgba(255,255,255,0.55)',
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  kindText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13.5,
    lineHeight: 17,
    color: rd.text,
  },
  off: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.7,
  },
});
