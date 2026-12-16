import { Confirm } from '../../ui/index';
import { ChoiceSheet } from './ChoiceSheet';
import { LinkSheet } from './LinkSheet';
import { PRIORITY_NAMES, priorityRank } from './model';
import type { Board, Card, LinkKind } from './types.ts';

export type Picker = { kind: 'column' } | { kind: 'priority' } | null;

export interface CardSheetsProps {
  card: Card;
  board: Board | null;
  menuOpen: boolean;
  picker: Picker;
  linkWay: LinkKind | null;
  confirm: 'archive' | 'delete' | null;
  sheetBusy: boolean;
  sheetError: string | null;
  onMenuPick: (value: string) => void;
  onCloseMenu: () => void;
  onPick: (value: string) => void;
  onClosePicker: () => void;
  onAddLink: (way: LinkKind, otherId: string) => void;
  onRemoveLink: (linkId: number) => void;
  onOpenOtherCard: (id: string) => void;
  onConfirm: () => void;
  onCancelConfirm: () => void;
}

export function CardSheets({
  card,
  board,
  menuOpen,
  picker,
  linkWay,
  confirm,
  sheetBusy,
  sheetError,
  onMenuPick,
  onCloseMenu,
  onPick,
  onClosePicker,
  onAddLink,
  onRemoveLink,
  onOpenOtherCard,
  onConfirm,
  onCancelConfirm,
}: CardSheetsProps) {
  const menuOptions = card.archived
    ? [
        { value: 'restore', label: 'Restore' },
        { value: 'delete', label: 'Delete', danger: true },
      ]
    : [
        { value: 'edit', label: 'Edit card' },
        { value: 'archive', label: 'Archive' },
        { value: 'delete', label: 'Delete', danger: true },
      ];
  return (
    <>
      {menuOpen ? (
        <ChoiceSheet
          title="Card actions"
          options={menuOptions}
          value={null}
          onPick={onMenuPick}
          onClose={onCloseMenu}
        />
      ) : null}
      {picker && board ? (
        <ChoiceSheet
          title={picker.kind === 'column' ? 'Column' : 'Priority'}
          options={
            picker.kind === 'column'
              ? board.columns.map((column) => ({
                  value: String(column.id),
                  label: column.name,
                }))
              : PRIORITY_NAMES.map((label, rank) => ({
                  value: String(rank),
                  label,
                }))
          }
          value={
            picker.kind === 'column'
              ? String(card.column_id)
              : String(priorityRank(card.priority))
          }
          onPick={onPick}
          onClose={onClosePicker}
          busy={sheetBusy}
          error={sheetError}
        />
      ) : null}
      {linkWay ? (
        <LinkSheet
          way={linkWay}
          card={card}
          board={board}
          onAdd={onAddLink}
          onRemove={onRemoveLink}
          onOpenCard={onOpenOtherCard}
          onClose={onClosePicker}
          busy={sheetBusy}
          error={sheetError}
        />
      ) : null}
      {confirm === 'archive' ? (
        <Confirm
          title={`Archive ${card.id}?`}
          message="It leaves the board until you restore it on the desktop."
          confirmLabel="Archive"
          onConfirm={onConfirm}
          onCancel={onCancelConfirm}
        />
      ) : null}
      {confirm === 'delete' ? (
        <Confirm
          title={`Delete ${card.id}?`}
          message="Its notes are deleted too. This can't be undone."
          confirmLabel="Delete"
          onConfirm={onConfirm}
          onCancel={onCancelConfirm}
        />
      ) : null}
    </>
  );
}
