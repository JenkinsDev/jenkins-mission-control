import { useState, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { CardTags } from './CardMeta';
import { ChecklistBar } from './ChecklistBar';
import { ChecklistSheet } from './ChecklistSheet';
import { ChoiceSheet } from './ChoiceSheet';
import { HistoryRow, HistorySheet } from './HistorySheet';
import {
  cardEvents,
  cardItems,
  cardTags,
  checklistCount,
  hasHistory,
  itemCount,
  tagLabels,
} from './items.ts';
import type { Card, Item, ItemKind, ItemState } from './types.ts';

// The checklist bar, tags, History row and their sheets, shared by the two card
// screens so both open the same sheets and wire the same item actions.

export interface CardExtrasProps {
  card: Card | null;
  canEdit: boolean;
  busy: boolean;
  error: string | null;
  now: number;
  onClearError: () => void;
  onAddItem: (text: string, kind?: ItemKind) => Promise<boolean>;
  onSetItemState: (
    itemId: number,
    state: ItemState,
    note?: string | null,
  ) => Promise<boolean>;
  onRemoveItem: (itemId: number) => Promise<boolean>;
}

export interface CardExtrasSlots {
  top: ReactNode;
  historyRow: ReactNode;
  sheets: ReactNode;
}

export function useCardExtras({
  card,
  canEdit,
  busy,
  error,
  now,
  onClearError,
  onAddItem,
  onSetItemState,
  onRemoveItem,
}: CardExtrasProps): CardExtrasSlots {
  const [itemMenu, setItemMenu] = useState<Item | null>(null);
  const [sheet, setSheet] = useState<'checklist' | 'history' | null>(null);
  const items = cardItems(card);
  const countText = checklistCount(itemCount(items));
  const events = cardEvents(card);
  const hasChecklist = Boolean(card && Array.isArray(card.items));
  const showHistory = hasChecklist && hasHistory(card);
  const tags = tagLabels(cardTags(card));

  const top =
    hasChecklist || tags.length ? (
      <>
        {hasChecklist ? (
          <ChecklistBar items={items} onPress={() => setSheet('checklist')} />
        ) : null}
        <CardTags tags={tags} style={styles.cardTags} />
      </>
    ) : null;

  const historyRow = showHistory ? (
    <HistoryRow count={events.length} onPress={() => setSheet('history')} />
  ) : null;

  const sheets = (
    <>
      {itemMenu ? (
        <ChoiceSheet
          title="Item"
          options={[
            ...(itemMenu.state === 'open'
              ? [{ value: 'skip', label: 'Skip' }]
              : [{ value: 'reopen', label: 'Reopen' }]),
            { value: 'remove', label: 'Remove', danger: true },
          ]}
          value={null}
          onPick={(value) => {
            const id = itemMenu.id;
            setItemMenu(null);
            onClearError();
            if (value === 'skip') void onSetItemState(id, 'skipped');
            else if (value === 'reopen') void onSetItemState(id, 'open');
            else void onRemoveItem(id);
          }}
          onClose={() => setItemMenu(null)}
          cancelLabel="Cancel"
        />
      ) : null}
      {card && sheet === 'checklist' ? (
        <ChecklistSheet
          items={items}
          canEdit={canEdit}
          busy={busy}
          error={error}
          historyCount={events.length}
          showHistory={showHistory}
          onClose={() => setSheet(null)}
          onAdd={onAddItem}
          onState={onSetItemState}
          onMenu={setItemMenu}
          onHistory={() => setSheet('history')}
        />
      ) : null}
      {card && sheet === 'history' ? (
        <HistorySheet
          events={events}
          now={now}
          checklistCount={countText}
          showChecklist={hasChecklist}
          onChecklist={() => setSheet('checklist')}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </>
  );

  return { top, historyRow, sheets };
}

const styles = StyleSheet.create({
  cardTags: {
    marginBottom: 4,
  },
});
