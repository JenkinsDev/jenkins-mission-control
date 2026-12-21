import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, Sheet, fontFamilies, rd } from '../../ui/index';
import { noteAge } from './format.ts';
import {
  CHECKLIST_TITLE,
  HISTORY_TITLE,
  eventCountText,
  historyByline,
  historyRow,
} from './items.ts';
import type { Event } from './types.ts';

// The card's History row and its sheet: one row per event, oldest first, with
// the time written the way note times are.

export function HistoryRow({ count, onPress }: { count: number; onPress: () => void }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.historyRow, pressed ? styles.pressed : null]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${HISTORY_TITLE}, ${eventCountText(count)}`}
    >
      <View style={styles.historyText}>
        <Text style={styles.historyLabel}>{HISTORY_TITLE}</Text>
        <Text style={styles.historySub}>{eventCountText(count)}</Text>
      </View>
      <Icon name="ch" size={16} color={rd.dim} />
    </Pressable>
  );
}

export function SheetLinkRow({
  label,
  sub,
  onPress,
}: {
  label: string;
  sub?: string | null;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.sheetLink, pressed ? styles.pressed : null]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={sub ? `${label}, ${sub}` : label}
    >
      <View style={styles.linkText}>
        <Text style={styles.sheetLinkLabel}>{label}</Text>
        {sub ? <Text style={styles.historySub}>{sub}</Text> : null}
      </View>
      <Icon name="ch" size={16} color={rd.dim} />
    </Pressable>
  );
}

export interface HistorySheetProps {
  events: readonly Event[];
  now: number;
  checklistCount: string | null;
  showChecklist: boolean;
  onChecklist: () => void;
  onClose: () => void;
}

export function HistorySheet({
  events,
  now,
  checklistCount,
  showChecklist,
  onChecklist,
  onClose,
}: HistorySheetProps) {
  const ordered = [...events].sort((a, b) => a.created_at - b.created_at || a.id - b.id);
  return (
    <Sheet onClose={onClose}>
      <Text style={styles.title}>{HISTORY_TITLE}</Text>
      <Text style={styles.sub}>{eventCountText(ordered.length)}</Text>
      <View style={styles.events}>
        {ordered.map((event, index) => {
          const row = historyRow(event);
          const by = historyByline(event, row);
          return (
            <View key={event.id} style={[styles.event, index === 0 ? styles.eventFirst : null]}>
              <View style={styles.eventDot} />
              <Text style={styles.eventText}>
                {row.what}
                {by ? <Text style={styles.eventBy}>{` by ${by}`}</Text> : null}
              </Text>
              <Text style={styles.eventTime}>{noteAge(event.created_at, now)}</Text>
            </View>
          );
        })}
      </View>
      {showChecklist ? (
        <SheetLinkRow
          label={CHECKLIST_TITLE}
          sub={checklistCount}
          onPress={onChecklist}
        />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 20,
    lineHeight: 26,
    color: rd.text,
  },
  sub: {
    marginTop: 2,
    marginBottom: 6,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  events: {
    marginTop: 4,
  },
  event: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  eventFirst: {
    borderTopWidth: 0,
  },
  eventDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginTop: 6,
    backgroundColor: rd.idle,
    flexShrink: 0,
  },
  eventText: {
    flex: 1,
    minWidth: 0,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: rd.muted,
  },
  eventBy: {
    color: rd.faint,
  },
  eventTime: {
    marginTop: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 48,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  historyText: {
    flex: 1,
    minWidth: 0,
  },
  historyLabel: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.muted,
  },
  historySub: {
    marginTop: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  sheetLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    width: '100%',
    minHeight: 48,
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  linkText: {
    flex: 1,
    minWidth: 0,
  },
  sheetLinkLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 19,
    color: rd.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
