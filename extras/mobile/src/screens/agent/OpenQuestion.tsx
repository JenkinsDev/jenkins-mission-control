import { memo, useMemo, useState } from "react";

import type { ChatItem } from "../../core/protocol.ts";
import { ChoicePanel } from "./ChoicePanel";
import { answerText } from "./entries";

export interface OpenQuestionProps {
  items: ChatItem[];
  canAct: boolean;
  onAnswer: (text: string) => void;
  onHide: () => void;
}

/** Codex's questions. The next message answers them, so all of them go in one. */
export const OpenQuestion = memo(function OpenQuestion({
  items,
  canAct,
  onAnswer,
  onHide,
}: OpenQuestionProps) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  const prompts = useMemo(
    () =>
      items.flatMap((item) =>
        (item.question?.questions ?? []).map((prompt) => ({
          key: `${item.id}:${prompt.id}`,
          text: prompt.text,
          options: prompt.options.map((option) => ({ ...option, key: option.label })),
        })),
      ),
    [items],
  );
  const choices = prompts.filter((prompt) => prompt.options.length > 0);

  return (
    <ChoicePanel
      heading={prompts.length > 1 ? `${prompts.length} questions` : "Question"}
      prompts={prompts}
      isPicked={(prompt, option) => picked[prompt] === option}
      onPick={(prompt, option) => setPicked((current) => ({ ...current, [prompt]: option }))}
      action={choices.length === 0 ? null : choices.length > 1 ? "Send answers" : "Send answer"}
      ready={choices.every((prompt) => picked[prompt.key])}
      canAct={canAct}
      onSend={() =>
        onAnswer(
          answerText(choices.map((prompt) => ({ question: prompt.text, label: picked[prompt.key] }))),
        )
      }
      onHide={onHide}
    />
  );
});
