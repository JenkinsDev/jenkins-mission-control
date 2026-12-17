import { Pressable, StyleSheet, Text, View } from "react-native";

import type { Terminal } from "../../core/protocol.ts";
import { Icon, ProgramIcon, fontFamilies, rd } from "../../ui";
import { programKey } from "../callouts/model.ts";
import { statusOf } from "../kanban/agent.ts";
import { StatusDot } from "../kanban/StatusDot";

export interface ChatHeaderProps {
  title: string;
  subtitle: string;
  terminal: Terminal | null;
  onBack: () => void;
  onMore: () => void;
}

/** The chat's top bar from round 30: back, the agent with its program and state, and more. */
export function ChatHeader({ title, subtitle, terminal, onBack, onMore }: ChatHeaderProps) {
  const program = programKey(terminal?.program);
  return (
    <View style={styles.bar}>
      <Pressable
        style={styles.button}
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={6}
      >
        <Icon name="back" size={18} color={rd.text} />
      </Pressable>
      <View style={styles.who}>
        <View style={styles.nameRow}>
          {program ? <ProgramIcon program={program} size={18} /> : null}
          <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
          {terminal ? <StatusDot status={statusOf(terminal)} /> : null}
        </View>
        {subtitle ? (
          <Text style={styles.where} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Pressable
        style={styles.button}
        onPress={onMore}
        accessibilityRole="button"
        accessibilityLabel="More actions"
        hitSlop={6}
      >
        <Icon name="dots" size={18} color={rd.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingTop: 6,
    paddingBottom: 10,
    paddingHorizontal: 14,
  },
  button: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: rd.card,
    alignItems: "center",
    justifyContent: "center",
  },
  who: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  name: {
    flexShrink: 1,
    fontFamily: fontFamilies.semiBold,
    fontSize: 16,
    lineHeight: 21,
    color: rd.text,
  },
  where: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
});
