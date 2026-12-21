// The machine the bar's dropdown picked, kept in shared state as hd.machine.
// The same file is copied into hd-bar, hd-side, hd-inbox, hd-kanban, hd-usage,
// hd-peek and hd-new (mods can't import each other's files): keep the copies
// the same.

import { machines, setShared, shared } from "herdr";

export const MACHINE_KEY = "hd.machine";

// Its name, or null for this computer. A name Herdr no longer lists counts as
// this computer.
export function selectedMachine() {
  const name = shared(MACHINE_KEY) ?? null;
  return typeof name === "string" && machines().some((m) => m.name === name) ? name : null;
}

// Whether that machine's core can be reached now. This computer always can.
export function machineOnline(name = selectedMachine()) {
  if (name === null) return true;
  return machines().find((m) => m.name === name)?.layout !== "unavailable";
}

export const selectMachine = (name) => setShared(MACHINE_KEY, name ?? null);

// The machine an agent or terminal address belongs to: "david-desktop/t3" is
// on david-desktop, "t3" on this computer.
export const machineOfAddress = (address) =>
  typeof address === "string" && address.includes("/") ? address.split("/")[0] : null;

// The address as that machine's own kanban server knows it: without the prefix.
export const localAddress = (address) =>
  typeof address === "string" && address.includes("/") ? address.slice(address.indexOf("/") + 1) : address;
