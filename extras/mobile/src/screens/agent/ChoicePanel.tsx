import { memo } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";

import { Button, Icon, IconButton, colors, fontFamilies, minTouch, radii, spacing, typography } from "../../ui";

export interface Choice {
  key: string;
  label: string;
  description?: string | null;
}

export interface ChoicePrompt {
  key: string;
  text: string;
  /** The command or reason behind a permission prompt. */
  detail?: string;
  multi?: boolean;
  options: Choice[];
}

export interface ChoicePanelProps {
  heading: string;
  prompts: ChoicePrompt[];
  isPicked: (prompt: string, option: string) => boolean;
  onPick: (prompt: string, option: string) => void;
  /** Shown when the agent takes an answer in other words. */
  own?: { value: string; onChange: (value: string) => void };
  action: string | null;
  ready: boolean;
  canAct: boolean;
  error?: string | null;
  onSend: () => void;
  onHide: () => void;
}

/** What an agent is asking, above the message box. Every agent's questions use it. */
export const ChoicePanel = memo(function ChoicePanel({
  heading,
  prompts,
  isPicked,
  onPick,
  own,
  action,
  ready,
  canAct,
  error,
  onSend,
  onHide,
}: ChoicePanelProps) {
  const { height } = useWindowDimensions();
  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <Text style={styles.heading}>{heading}</Text>
        <IconButton icon="D" label="Hide the question" color={colors.dim} onPress={onHide} />
      </View>
      <ScrollView style={{ maxHeight: height * 0.42 }} keyboardShouldPersistTaps="handled">
        {prompts.map((prompt) => (
          <View key={prompt.key} style={styles.prompt}>
            <Text style={styles.text}>{prompt.text}</Text>
            {prompt.detail ? (
              <Text style={styles.detail} selectable>
                {prompt.detail}
              </Text>
            ) : null}
            {prompt.options.map((option) => {
              const on = isPicked(prompt.key, option.key);
              return (
                <Pressable
                  key={option.key}
                  style={({ pressed }) => [
                    styles.option,
                    on ? styles.optionOn : null,
                    pressed ? styles.pressed : null,
                  ]}
                  onPress={() => onPick(prompt.key, option.key)}
                  disabled={!canAct}
                  accessibilityRole={prompt.multi ? "checkbox" : "radio"}
                  accessibilityLabel={option.label}
                  accessibilityState={{ checked: on, disabled: !canAct }}
                >
                  <View style={styles.optionText}>
                    <Text style={styles.label}>{option.label}</Text>
                    {option.description ? (
                      <Text style={styles.description}>{option.description}</Text>
                    ) : null}
                  </View>
                  {on ? <Icon name="check" size={18} color={colors.accent} /> : null}
                </Pressable>
              );
            })}
          </View>
        ))}
        {own ? (
          <TextInput
            style={styles.own}
            value={own.value}
            onChangeText={own.onChange}
            placeholder="Type another answer"
            placeholderTextColor={colors.dim}
            editable={canAct}
            accessibilityLabel="Type another answer"
          />
        ) : null}
      </ScrollView>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {action ? (
        <Button
          style={styles.send}
          label={action}
          variant="primary"
          disabled={!canAct || !ready}
          onPress={onSend}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  panel: {
    paddingHorizontal: spacing.screenEdge,
    paddingBottom: spacing.x12,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginRight: -12,
  },
  heading: {
    ...typography.smallMedium,
    color: colors.accent,
  },
  prompt: {
    paddingBottom: spacing.x12,
    gap: spacing.x8,
  },
  text: {
    ...typography.body,
    color: colors.text,
    marginBottom: spacing.x4,
  },
  option: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.x12,
    paddingHorizontal: spacing.x12,
    paddingVertical: 10,
    borderRadius: radii.button,
    borderWidth: 1,
    borderColor: colors.sheetBorder,
  },
  optionOn: {
    borderColor: colors.accentLine,
    backgroundColor: colors.tabSelectedPill,
  },
  pressed: {
    opacity: 0.7,
  },
  send: {
    marginTop: spacing.x8,
  },
  optionText: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    ...typography.body,
    color: colors.text,
  },
  description: {
    ...typography.small,
    color: colors.dim,
  },
  detail: {
    ...typography.small,
    fontFamily: fontFamilies.mono,
    color: colors.dim,
    marginBottom: spacing.x4,
  },
  own: {
    ...typography.body,
    minHeight: minTouch,
    color: colors.text,
    paddingHorizontal: spacing.x12,
    borderRadius: radii.button,
    borderWidth: 1,
    borderColor: colors.sheetBorder,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
    paddingTop: spacing.x8,
  },
});
