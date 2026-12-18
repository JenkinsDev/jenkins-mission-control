export interface ActiveChoiceInput {
  machines: { id: string; online: boolean }[];
  lists: Record<string, { projects: { id: string }[]; offline?: boolean } | undefined>;
  activeMachineId: string | null;
  /** The machine of the board on screen, if one is loaded. */
  boardMachineId: string | null;
  /** The machine the user last picked a board on in the board menu. */
  pickedMachineId: string | null;
}

export interface ActiveChoice {
  machineId: string | null;
  projectId: string | null;
}

/**
 * Which machine, and which of its boards, the Kanban tab should show. Returns null to
 * keep the current choice.
 *
 * When the active machine is gone, the first online machine is chosen. When it is
 * offline and nothing from it is loaded, the tab falls back to the first online machine
 * with projects, opening its first board. A machine the user picked, or one whose board
 * is already on screen, is kept even when it goes offline.
 */
export function chooseActive(input: ActiveChoiceInput): ActiveChoice | null {
  const { machines, lists, activeMachineId, boardMachineId, pickedMachineId } = input;
  const active = activeMachineId
    ? machines.find((machine) => machine.id === activeMachineId)
    : undefined;
  if (!active) {
    const next = machines.find((machine) => machine.online)?.id ?? machines[0]?.id ?? null;
    if (next === activeMachineId) return null;
    return { machineId: next, projectId: null };
  }
  if (pickedMachineId === active.id || boardMachineId === active.id) return null;
  const offline = !active.online || Boolean(lists[active.id]?.offline);
  if (!offline) return null;
  for (const machine of machines) {
    if (machine.id === active.id || !machine.online) continue;
    const list = lists[machine.id];
    if (!list || list.offline || !list.projects.length) continue;
    return { machineId: machine.id, projectId: list.projects[0].id };
  }
  return null;
}
