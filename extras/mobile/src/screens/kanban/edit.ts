import type { Card } from './types.ts';

export interface CardEdit {
  title: string;
  description: string;
  baseTitle: string;
  baseDescription: string;
  baseRev: number;
}

export function editOf(card: Pick<Card, 'title' | 'description' | 'rev'>): CardEdit {
  return {
    title: card.title,
    description: card.description,
    baseTitle: card.title,
    baseDescription: card.description,
    baseRev: card.rev,
  };
}

export function isDirty(edit: CardEdit): boolean {
  return edit.title !== edit.baseTitle || edit.description !== edit.baseDescription;
}

// A newer card replaces the draft only when the person has nothing unsaved.
export function refreshEdit(edit: CardEdit, card: Pick<Card, 'title' | 'description' | 'rev'>): CardEdit {
  return isDirty(edit) ? edit : editOf(card);
}

export function withTitle(edit: CardEdit, title: string): CardEdit {
  return { ...edit, title };
}

export function withDescription(edit: CardEdit, description: string): CardEdit {
  return { ...edit, description };
}
