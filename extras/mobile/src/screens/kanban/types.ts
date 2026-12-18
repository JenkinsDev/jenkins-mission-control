// Shapes from docs/contracts/kanban.md.

export type Priority = 'urgent' | 'high' | 'normal' | 'low';

export interface Project {
  id: string;
  name: string;
  folder: string | null;
  archived: boolean;
  created_at: number;
  updated_at: number;
}

export interface ProjectWithCount extends Project {
  cards: number;
}

export interface Column {
  id: number;
  name: string;
  position: number;
  done: boolean;
}

export interface Link {
  id: number;
  kind: 'needs' | 'with';
  from: string;
  to: string;
}

export interface Note {
  id: number;
  author: string;
  body: string;
  created_at: number;
}

export interface CardSummary {
  id: string;
  column_id: number;
  position: number;
  title: string;
  agent: string | null;
  rev: number;
  archived: boolean;
  updated_at: number;
  priority: Priority | null;
  has_description: boolean;
  /** Slugs of its unarchived features. Missing from a server without features. */
  features?: string[];
}

export interface Card extends Omit<CardSummary, 'notes'> {
  project_id: string;
  description: string;
  created_at: number;
  links: Link[];
  notes: Note[];
}

export type FeatureState = 'no_cards' | 'nothing_left' | 'stale' | 'active';

export interface Feature {
  id: number;
  slug: string;
  title: string;
  archived: boolean;
  state: FeatureState;
  /** Ids of its unarchived cards, in board order. */
  cards: string[];
  /** How many of those cards are not in a done column. */
  open: number;
  last_activity: number | null;
  created_at: number;
  updated_at: number;
}

export interface BoardColumn extends Column {
  cards: CardSummary[];
}

export interface Board {
  project: Project;
  columns: BoardColumn[];
  links: Link[];
  rev: number;
  archived?: CardSummary[];
  /** Missing from a server without features. */
  features?: Feature[];
  archived_features?: Feature[];
}

export interface ProjectsResponse {
  projects: ProjectWithCount[];
  rev: number;
}

export interface CardPatch {
  title?: string;
  description?: string;
  rev?: number;
  agent?: string | null;
  archived?: boolean;
  priority?: Priority | null;
  features?: string[];
}

export interface FeaturePatch {
  title?: string;
  archived?: boolean;
}

export interface ColumnPatch {
  name?: string;
  position?: number;
  done?: boolean;
}

export interface ProjectPatch {
  name?: string;
  folder?: string | null;
  archived?: boolean;
}

export interface LinkKind {
  key: string;
  kind: 'needs' | 'with';
  label: string;
  mine(link: Link, cardId: string): boolean;
  make(cardId: string, otherId: string): { kind: 'needs' | 'with'; from: string; to: string };
}
