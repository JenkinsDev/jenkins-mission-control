import type { Card } from './types.ts';

const HOW = 'The card is on the mc-kanban MCP server. Read it with get_card. Claim it with claim_card, giving your $HC_TERMINAL_ID as the agent. Add a note when you start, when you finish and when you are blocked, and move the card to the column that fits as you go.';

// The message the desktop builds in hd-kanban/agent.js.
export function cardBrief(card: Pick<Card, 'id' | 'title' | 'description'>): string {
  const parts = [`Work on kanban card ${card.id}: ${card.title}`];
  if (card.description) parts.push(card.description);
  parts.push(HOW);
  return parts.join('\n\n');
}
