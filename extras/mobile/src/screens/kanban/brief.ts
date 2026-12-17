import type { Card } from './types.ts';

const HOW = 'The card is on the mc-kanban MCP server. Begin with start_card, giving your $HC_TERMINAL_ID as the agent and a note on what you will do. It claims the card, moves it to In progress and shows it to you. If you get blocked, say why with add_note. When the work is done, call finish_card with a note on what you did. It moves the card to Done and releases it.';

// The message the desktop builds in hd-kanban/agent.js.
export function cardBrief(card: Pick<Card, 'id' | 'title' | 'description'>): string {
  const parts = [`Work on kanban card ${card.id}: ${card.title}`];
  if (card.description) parts.push(card.description);
  parts.push(HOW);
  return parts.join('\n\n');
}
