// Opens the New dialog to start an agent on a card: the project's folder picked,
// the first message written, and a jump to the Workspace view once it starts.

import { openOverlay } from "herdr";

const HOW = "The card is on the mc-kanban MCP server. Read it with get_card. Claim it with claim_card, giving your $HC_TERMINAL_ID as the agent. Add a note when you start, when you finish and when you are blocked, and move the card to the column that fits as you go.";

export function startAgentOn(card, project) {
  const parts = [`Work on kanban card ${card.id}: ${card.title}`];
  if (card.description) parts.push(card.description);
  parts.push(HOW);
  openOverlay({
    mod: "hd-new", kind: "dialog", width: 560, height: 600,
    props: { folder: project.folder, brief: parts.join("\n\n"), show: "workspace" },
  });
}
