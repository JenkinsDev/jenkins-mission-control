import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { StatusMark, colors, minTouch, typography, type Status } from '../../ui';
import type { InboxStatus } from '../../core/index.ts';
import {
  sameCardRow,
  sameHelperRow,
  type CardRowModel,
  type HelperRowModel,
} from './model.ts';


// This older screen shows errored agents as blocked, as it did before stalled was split out.
function oldStatus(status: InboxStatus): Status {
  return status === 'stalled' ? 'blocked' : status;
}

export interface AgentCardProps {
  row: CardRowModel;
  onOpen: (row: CardRowModel) => void;
  onLongPress: (row: CardRowModel) => void;
  onToggleHelpers: (key: string) => void;
  onOpenHelper: (helper: HelperRowModel) => void;
  onLongPressHelper: (helper: HelperRowModel) => void;
}

interface HelperRowProps {
  helper: HelperRowModel;
  onOpen: (helper: HelperRowModel) => void;
  onLongPress: (helper: HelperRowModel) => void;
}

const HelperRow = memo(
  function HelperRow({ helper, onOpen, onLongPress }: HelperRowProps) {
    return (
      <Pressable
        style={({ pressed }) => [styles.helperRow, pressed ? styles.pressed : null]}
        onPress={() => onOpen(helper)}
        onLongPress={() => onLongPress(helper)}
        delayLongPress={400}
        accessibilityRole="button"
        accessibilityLabel={`${helper.name}, ${helper.status}`}
        accessibilityHint="Long press for actions"
      >
        <StatusMark status={oldStatus(helper.status)} />
        <Text style={styles.helperName} numberOfLines={2} ellipsizeMode="tail">
          {helper.name}
        </Text>
        {helper.line ? (
          <Text style={styles.helperLine} numberOfLines={2} ellipsizeMode="tail">
            {helper.line}
          </Text>
        ) : null}
      </Pressable>
    );
  },
  (previous, next) =>
    sameHelperRow(previous.helper, next.helper) &&
    previous.onOpen === next.onOpen &&
    previous.onLongPress === next.onLongPress,
);

function AgentCardBase({
  row,
  onOpen,
  onLongPress,
  onToggleHelpers,
  onOpenHelper,
  onLongPressHelper,
}: AgentCardProps) {
  return (
    <>
      <Pressable
        style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}
        onPress={() => onOpen(row)}
        onLongPress={() => onLongPress(row)}
        delayLongPress={400}
        accessibilityRole="button"
        accessibilityLabel={`${row.name}, ${row.status}`}
        accessibilityHint="Long press for actions"
      >
        <StatusMark status={oldStatus(row.status)} style={styles.dot} />
        <View style={styles.body}>
          <View style={styles.titleLine}>
            <Text style={styles.title} numberOfLines={2} ellipsizeMode="tail">
              {row.name}
            </Text>
            {row.age ? <Text style={styles.age}>{row.age}</Text> : null}
          </View>
          {row.line ? (
            <Text style={styles.line} numberOfLines={2} ellipsizeMode="tail">
              {row.line}
            </Text>
          ) : null}
          {row.subtitle ? (
            <Text style={styles.subtitle} numberOfLines={2} ellipsizeMode="tail">
              {row.subtitle}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {row.helpers.length > 0 || row.moreLabel ? (
        <View style={styles.helpers}>
          {row.helpers.map((helper) => (
            <HelperRow
              key={helper.key}
              helper={helper}
              onOpen={onOpenHelper}
              onLongPress={onLongPressHelper}
            />
          ))}
          {row.moreLabel ? (
            <Pressable
              style={({ pressed }) => [styles.more, pressed ? styles.pressed : null]}
              onPress={() => onToggleHelpers(row.key)}
              accessibilityRole="button"
              accessibilityLabel={row.moreLabel}
            >
              <Text style={styles.moreText}>{row.moreLabel}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

export const AgentCard = memo(
  AgentCardBase,
  (previous, next) =>
    sameCardRow(previous.row, next.row) &&
    previous.onOpen === next.onOpen &&
    previous.onLongPress === next.onLongPress &&
    previous.onToggleHelpers === next.onToggleHelpers &&
    previous.onOpenHelper === next.onOpenHelper &&
    previous.onLongPressHelper === next.onLongPressHelper,
);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
    minHeight: minTouch,
  },
  dot: {
    marginTop: 6,
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  title: {
    ...typography.label,
    flex: 1,
    minWidth: 0,
  },
  age: {
    ...typography.small,
    color: colors.dim,
    flexShrink: 0,
  },
  line: {
    ...typography.small,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: 2,
  },
  subtitle: {
    ...typography.small,
    color: colors.dim,
    marginTop: 1,
  },
  pressed: {
    opacity: 0.7,
  },
  helpers: {
    marginLeft: 37,
    marginRight: 16,
    marginTop: -3,
    marginBottom: 10,
    borderLeftWidth: 1.5,
    borderLeftColor: 'rgba(255,255,255,0.11)',
    paddingLeft: 13,
  },
  helperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: minTouch,
    paddingVertical: 4,
  },
  helperName: {
    ...typography.small,
    color: colors.text,
    flexShrink: 1,
  },
  helperLine: {
    ...typography.small,
    color: colors.dim,
    flex: 1,
    minWidth: 0,
  },
  more: {
    minHeight: minTouch,
    justifyContent: 'center',
  },
  moreText: {
    ...typography.small,
    fontSize: 12,
    lineHeight: 16,
    color: colors.dim,
  },
});
