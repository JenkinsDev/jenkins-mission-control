export type ControlKeyId = "esc" | "tab" | "up" | "down" | "enter";

export function encodeControlKey(key: ControlKeyId, ctrl: boolean): string {
  if (key === "esc") return "\u001b";
  if (key === "tab") return ctrl ? "\u001b[1;5I" : "\t";
  if (key === "up") return ctrl ? "\u001b[1;5A" : "\u001b[A";
  if (key === "down") return ctrl ? "\u001b[1;5B" : "\u001b[B";
  return "\r";
}

export interface PromptKeyDef {
  name: string;
  label?: string;
  icon?: "L" | "R" | "U" | "D";
  accessibilityLabel: string;
}

const NUMBER_KEYS: Record<string, PromptKeyDef> = {
  "1": { name: "1", label: "1", accessibilityLabel: "Option 1" },
  "2": { name: "2", label: "2", accessibilityLabel: "Option 2" },
  "3": { name: "3", label: "3", accessibilityLabel: "Option 3" },
  "4": { name: "4", label: "4", accessibilityLabel: "Option 4" },
  "5": { name: "5", label: "5", accessibilityLabel: "Option 5" },
  "6": { name: "6", label: "6", accessibilityLabel: "Option 6" },
  "7": { name: "7", label: "7", accessibilityLabel: "Option 7" },
  "8": { name: "8", label: "8", accessibilityLabel: "Option 8" },
  "9": { name: "9", label: "9", accessibilityLabel: "Option 9" },
};

const FIXED_KEYS: Record<string, PromptKeyDef> = {
  esc: { name: "esc", label: "esc", accessibilityLabel: "Escape" },
  left: { name: "left", icon: "L", accessibilityLabel: "Left" },
  right: { name: "right", icon: "R", accessibilityLabel: "Right" },
  up: { name: "up", icon: "U", accessibilityLabel: "Up" },
  down: { name: "down", icon: "D", accessibilityLabel: "Down" },
  space: { name: "space", label: "space", accessibilityLabel: "Space" },
};

/**
 * Key rows for a blocked prompt. Up to 6 numbers fit one row with esc and
 * the arrows; 7 to 9 continue on a second row. Navigation keys get their own row.
 */
export function promptKeyRows(optionCount: number): PromptKeyDef[][] {
  const count = Math.max(1, Math.min(9, Math.floor(optionCount) || 3));
  const numbers: string[] = [];
  for (let n = 1; n <= count; n += 1) numbers.push(String(n));
  const numberKeys = numbers.map((n) => NUMBER_KEYS[n]);

  const rows: PromptKeyDef[][] = [];
  if (numberKeys.length <= 6) {
    rows.push([FIXED_KEYS.esc, ...numberKeys, FIXED_KEYS.up, FIXED_KEYS.down]);
  } else {
    rows.push([
      FIXED_KEYS.esc,
      ...numberKeys.slice(0, 6),
      FIXED_KEYS.up,
      FIXED_KEYS.down,
    ]);
    rows.push(numberKeys.slice(6));
  }
  rows.push([FIXED_KEYS.left, FIXED_KEYS.right, FIXED_KEYS.space]);
  return rows;
}
