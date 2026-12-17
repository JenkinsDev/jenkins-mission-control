import { StyleSheet, Text, View } from "react-native";

import type { QuestionInfo, QuestionPrompt } from "../../core/protocol.ts";
import { Icon, fontFamilies, rd } from "../../ui";
import { answerLabels } from "./text";

function answerFor(
  question: QuestionPrompt,
  answers: Record<string, string | string[]> | null | undefined,
): string[] {
  if (!answers) return [];
  const direct = answers[question.id];
  if (direct !== undefined) return answerLabels(direct);
  const byText = answers[question.text];
  if (byText !== undefined) return answerLabels(byText);
  return [];
}

export function QuestionCard({ question }: { question: QuestionInfo }) {
  const prompts = question.questions ?? [];
  const answers = question.answers ?? null;
  if (prompts.length === 0) return null;
  const answered = answers !== null && Object.keys(answers).length > 0;

  return (
    <View style={styles.card}>
      <Text style={answered ? styles.eyebrowDone : styles.eyebrow}>
        {answered ? "Answered" : "Asking you"}
      </Text>
      {prompts.map((prompt) => {
        const selected = answerFor(prompt, answers);
        const optionLabels = new Set(prompt.options.map((option) => option.label));
        const extra = selected.filter((value) => !optionLabels.has(value));
        return (
          <View key={prompt.id} style={styles.prompt}>
            {prompt.header ? <Text style={styles.header}>{prompt.header}</Text> : null}
            <Text style={styles.text}>{prompt.text}</Text>
            {prompt.options.length > 0 ? (
              <View style={styles.options}>
                {prompt.options.map((option) => {
                  const on = selected.includes(option.label);
                  return (
                    <View
                      key={option.label}
                      style={[styles.option, on ? styles.optionSelected : null]}
                    >
                      {on ? <Icon name="check" size={16} color={rd.text} /> : null}
                      <View style={styles.optionText}>
                        <Text style={[styles.optionLabel, on ? styles.optionLabelOn : null]}>
                          {option.label}
                        </Text>
                        {option.description && option.description !== option.label ? (
                          <Text style={styles.optionDescription}>{option.description}</Text>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}
            {extra.length > 0 ? (
              <Text style={styles.extra}>Answer: {extra.join(", ")}</Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

// A question inside the agent's turn card, as in round 30's turn cards.
const styles = StyleSheet.create({
  card: {
    gap: 12,
    paddingTop: 2,
  },
  prompt: {
    gap: 8,
  },
  eyebrow: {
    marginBottom: -6,
    fontFamily: fontFamilies.semiBold,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.needs,
  },
  eyebrowDone: {
    marginBottom: -6,
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  header: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  text: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    lineHeight: 21,
    color: rd.text,
  },
  options: {
    gap: 8,
  },
  option: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "transparent",
    backgroundColor: "rgba(255,255,255,0.05)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  optionSelected: {
    borderColor: "rgba(255,255,255,0.55)",
    backgroundColor: "rgba(255,255,255,0.10)",
  },
  optionText: {
    flex: 1,
    minWidth: 0,
  },
  optionLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 19,
    color: rd.muted,
  },
  optionLabelOn: {
    color: rd.text,
  },
  optionDescription: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  extra: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
});
