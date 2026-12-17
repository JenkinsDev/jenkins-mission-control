// Opens the New dialog to start an agent on a card: the project's folder picked,
// the first message written, and a jump to the Workspace view once it starts.

import { openOverlay } from "herdr";

const HOW = "The card is on the mc-kanban MCP server. Begin with start_card, giving your $HC_TERMINAL_ID as the agent and a note on what you will do. It claims the card, moves it to In progress and shows it to you. If you get blocked, say why with add_note. When the work is done, call finish_card with a note on what you did. It moves the card to Done and releases it.";

export function startAgentOn(card, project) {
  const parts = [`Work on kanban card ${card.id}: ${card.title}`];
  if (card.description) parts.push(card.description);
  parts.push(HOW);
  openOverlay({
    mod: "hd-new", kind: "dialog", width: 560, height: 600,
    props: { folder: project.folder, brief: parts.join("\n\n"), show: "workspace" },
  });
}
