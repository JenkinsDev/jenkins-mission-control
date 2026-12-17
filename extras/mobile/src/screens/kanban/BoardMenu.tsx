import Animated, { Easing, Keyframe } from 'react-native-reanimated';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';

import { useConnection } from '../../app/hooks';
import type { KanbanBoardMachine } from '../../core/kanban.ts';
import { curves, fontFamilies, rd } from '../../ui/index';
import { cardCountText, machineKind, type MachineKind } from './board.ts';
import type { ProjectWithCount } from './types.ts';

export interface MachineListsView {
  projects: ProjectWithCount[];
  loaded?: boolean;
  offline?: boolean;
  error?: string | null;
}

function MachineGlyph({ kind, color }: { kind: MachineKind; color: string }) {
  return (
    <Svg
      width={15}
      height={15}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === 'laptop' ? (
        <>
          <Rect x={5} y={5} width={14} height={10} rx={1.5} />
          <Path d="M3 19h18" />
        </>
      ) : (
        <>
          <Rect x={3} y={4} width={18} height={12} rx={2} />
          <Path d="M9 20h6M12 16v4" />
        </>
      )}
    </Svg>
  );
}

function TickGlyph() {
  return (
    <Svg
      width={15}
      height={15}
      viewBox="0 0 24 24"
      fill="none"
      stroke={rd.text}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  );
}

function MachineHeading({ machine }: { machine: KanbanBoardMachine }) {
  const connection = useConnection(machine.id);
  const platform = connection?.environment?.platform ?? connection?.state?.environment?.platform;
  return (
    <View style={styles.heading}>
      <MachineGlyph kind={machineKind(platform)} color={rd.faint} />
      <Text style={styles.headingText} numberOfLines={1}>
        {machine.name}
      </Text>
    </View>
  );
}

export interface BoardMenuProps {
  machines: KanbanBoardMachine[];
  lists: Record<string, MachineListsView>;
  activeMachineId: string | null;
  activeProjectId: string | null;
  onSelect: (machineId: string, projectId: string) => void;
}

/** The board chip's menu: every machine with its boards, grouped by machine. */
export function BoardMenu({
  machines,
  lists,
  activeMachineId,
  activeProjectId,
  onSelect,
}: BoardMenuProps) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      style={[styles.menu, { maxHeight: height - insets.top - 56 - 120 }]}
      entering={MENU_IN}
      exiting={MENU_OUT}
    >
      <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
        {machines.map((machine, index) => {
          const list = lists[machine.id];
          const projects = list?.projects ?? [];
          return (
            <View key={machine.id} style={index > 0 ? styles.section : null}>
              <MachineHeading machine={machine} />
              {projects.map((project) => {
                const on = machine.id === activeMachineId && project.id === activeProjectId;
                return (
                  <Pressable
                    key={project.id}
                    style={[styles.row, styles.boardRow, on ? styles.rowOn : null]}
                    onPress={() => onSelect(machine.id, project.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${project.name}, ${cardCountText(project.cards)}`}
                    accessibilityState={{ selected: on }}
                  >
                    <View style={styles.kid}>
                      <Text style={styles.kidText}>{project.id}</Text>
                    </View>
                    <View style={styles.rowBody}>
                      <Text style={styles.rowName} numberOfLines={1}>
                        {project.name}
                      </Text>
                      <Text style={styles.rowCount}>{cardCountText(project.cards)}</Text>
                    </View>
                    {on ? <TickGlyph /> : null}
                  </Pressable>
                );
              })}
              {!projects.length && (!machine.online || list?.offline) ? (
                <Text style={styles.none}>Offline</Text>
              ) : !projects.length && list?.loaded ? (
                <Text style={styles.none}>No boards</Text>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
    </Animated.View>
  );
}

export interface MoreMenuProps {
  canManage: boolean;
  onColumns: () => void;
  onArchived: () => void;
  onBoards: () => void;
}

/** The three-dot button's menu: the board actions, styled like the board menu. */
export function MoreMenu({ canManage, onColumns, onArchived, onBoards }: MoreMenuProps) {
  const items = [
    { key: 'columns', label: 'Columns', run: onColumns },
    { key: 'archived', label: 'Archived cards', run: onArchived },
    { key: 'boards', label: 'Boards', run: onBoards },
  ];
  return (
    <Animated.View style={styles.menu} entering={MENU_IN} exiting={MENU_OUT}>
      {items.map((item) => (
        <Pressable
          key={item.key}
          style={({ pressed }) => [
            styles.row,
            pressed && canManage ? styles.rowOn : null,
          ]}
          onPress={item.run}
          disabled={!canManage}
          accessibilityRole="button"
          accessibilityLabel={item.label}
          accessibilityState={{ disabled: !canManage }}
        >
          <Text style={styles.rowName}>{item.label}</Text>
        </Pressable>
      ))}
    </Animated.View>
  );
}

// The menu pops out of the board chip: it fades in and grows from 92%, on the mock's
// spring curve, and fades out quickly when it closes.
const MENU_IN = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: -6 }, { scale: 0.92 }] },
  100: {
    opacity: 1,
    transform: [{ translateY: 0 }, { scale: 1 }],
    easing: Easing.bezier(...curves.spring),
  },
}).duration(220);
const MENU_OUT = new Keyframe({
  0: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  100: {
    opacity: 0,
    transform: [{ translateY: -4 }, { scale: 0.96 }],
    easing: Easing.bezier(0.4, 0, 1, 1),
  },
}).duration(140);

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    top: 56,
    left: 14,
    width: 288,
    zIndex: 9,
    backgroundColor: '#1b1c2b',
    borderRadius: 16,
    padding: 6,
    // A hairline edge and a deeper shadow lift it off the dimmed page.
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    transformOrigin: 'top left',
    elevation: 24,
    shadowColor: '#000000',
    shadowOpacity: 0.6,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 20 },
  },
  // A hairline between one machine's boards and the next machine.
  section: {
    marginTop: 6,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 10,
    paddingBottom: 8,
    paddingHorizontal: 10,
  },
  headingText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%',
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  boardRow: {
    minHeight: 58,
  },
  rowOn: {
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  kid: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  kidText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: rd.text,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  rowName: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    lineHeight: 20,
    color: rd.text,
  },
  rowCount: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  none: {
    paddingHorizontal: 10,
    paddingBottom: 10,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: rd.faint,
  },
});
