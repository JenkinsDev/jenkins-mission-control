import { StyleSheet, Text, View } from "react-native";

import type { QuestionInfo, QuestionPrompt } from "../../core/protocol.ts";
import { Icon, colors, radii, spacing, typography } from "../../ui";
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

  return (
    <View style={styles.card}>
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
                      {on ? <Icon name="check" size={16} color={colors.accent} /> : null}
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

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.chip,
    padding: spacing.x12,
    marginBottom: spacing.x16,
    gap: spacing.x12,
  },
  prompt: {
    gap: spacing.x8,
  },
  header: {
    ...typography.smallMedium,
    color: colors.accent,
  },
  text: {
    ...typography.body,
    color: colors.text,
  },
  options: {
    gap: spacing.x8,
  },
  option: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.x8,
    borderRadius: radii.chip,
    borderWidth: 1,
    borderColor: colors.divider,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  optionSelected: {
    borderColor: colors.accent,
    backgroundColor: "rgba(167,139,250,0.14)",
  },
  optionText: {
    flex: 1,
    minWidth: 0,
  },
  optionLabel: {
    ...typography.medium,
    color: colors.muted,
  },
  optionLabelOn: {
    color: colors.text,
  },
  optionDescription: {
    ...typography.small,
    color: colors.muted,
  },
  extra: {
    ...typography.small,
    color: colors.muted,
  },
});
