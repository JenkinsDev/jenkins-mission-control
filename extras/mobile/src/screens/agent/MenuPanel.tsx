import { memo, useState } from "react";

import type { WaitingMenu } from "../../core/protocol.ts";
import { ChoicePanel } from "./ChoicePanel";

export interface MenuPanelProps {
  menu: WaitingMenu;
  busy: boolean;
  canAct: boolean;
  error: string | null;
  onChoose: (picks: string[], text?: string) => void;
  onHide: () => void;
}

const HEADINGS = { question: "Question", approval: "Needs your approval", review: "Your answers" };

/** The menu a blocked agent is waiting on. Mount it with the menu's id as its key. */
export const MenuPanel = memo(function MenuPanel({
  menu,
  busy,
  canAct,
  error,
  onChoose,
  onHide,
}: MenuPanelProps) {
  const [picks, setPicks] = useState(() =>
    menu.options.filter((option) => option.checked).map((option) => option.key),
  );
  const [own, setOwn] = useState("");
  const review = menu.kind === "review";
  const typed = own.trim();

  const pick = (_: string, key: string) => {
    setOwn("");
    setPicks((current) => {
      if (!menu.multi) return [key];
      return current.includes(key) ? current.filter((other) => other !== key) : [...current, key];
    });
  };

  return (
    <ChoicePanel
      heading={HEADINGS[menu.kind]}
      prompts={[
        {
          key: menu.id,
          text: menu.text,
          detail: menu.detail,
          multi: menu.multi,
          options: review ? [] : menu.options,
        },
      ]}
      isPicked={(_, option) => picks.includes(option)}
      onPick={pick}
      own={
        menu.typed
          ? {
              value: own,
              onChange: (value) => {
                setOwn(value);
                if (value.trim()) setPicks([]);
              },
            }
          : undefined
      }
      action={review ? "Submit answers" : menu.more ? "Next" : "Send answer"}
      ready={review || picks.length > 0 || typed.length > 0}
      canAct={canAct && !busy}
      error={error}
      onSend={() => {
        if (review) onChoose([menu.options[0].key]);
        else if (typed) onChoose([], typed);
        else onChoose(picks);
      }}
      onHide={onHide}
    />
  );
});
