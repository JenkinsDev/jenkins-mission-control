import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';

import { useCallouts, useInbox } from '../../app/hooks.ts';
import { useNav } from '../../app/routes.ts';
import { useShell } from '../../app/shell.ts';
import { fontFamilies, rd, rdRadii } from '../../ui';
import { CalloutSheet, DecisionCard } from '../callouts';
import { useAgentIndex } from '../callouts/useAgents.ts';
import { useNow } from '../callouts/useNow.ts';
import {
  EmptyCard,
  ReadAgentRow,
  ReadNoteRow,
  RunningRow,
  StalledRow,
  WaitingCard,
} from './HomeCards.tsx';
import { LaneBar } from './LaneBar.tsx';
import { HOME_SECTIONS, buildHomeData } from './model.ts';

const GAP = 14;
const EDGE = 14;
const LANE_INSET = 30;

/** The mock's 360 wide phone gives a 302 wide lane, the same rule as Kanban's columns. */
function laneWidthFor(width: number): number {
  return width - EDGE * 2 - LANE_INSET;
}

export function HomeScreen() {
  const shell = useShell();
  const nav = useNav();
  const { width } = useWindowDimensions();
  const inbox = useInbox();
  const callouts = useCallouts();
  const agents = useAgentIndex();
  const now = useNow();
  const data = useMemo(
    () => buildHomeData(inbox, callouts, agents),
    [agents, callouts, inbox],
  );

  const shellRef = useRef(shell);
  shellRef.current = shell;
  // The mock has no status bar: its top offsets start below the phone's.
  const insets = useSafeAreaInsets();
  const laneWidth = laneWidthFor(width);
  const step = laneWidth + GAP;
  const last = HOME_SECTIONS.length - 1;

  const scrollRef = useRef<ScrollViewInstance>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const reportedRef = useRef(0);
  const goingRef = useRef<number | null>(null);
  const atLastRef = useRef(false);
  // Each lane's own vertical offset. The Aurora follows the lane in view.
  const laneOffsets = useRef<number[]>(HOME_SECTIONS.map(() => 0));
  const [selected, setSelected] = useState<{ machineId: string; id: number } | null>(null);

  const settle = (next: number) => {
    reportedRef.current = next;
    atLastRef.current = next === last;
    shellRef.current.homeScrollY.value = laneOffsets.current[next] ?? 0;
    setActiveIndex(next);
  };

  const report = (offsetX: number) => {
    const next = Math.min(last, Math.max(0, Math.round(offsetX / step)));
    if (goingRef.current !== null) {
      if (next !== goingRef.current) return;
      goingRef.current = null;
      settle(next);
      return;
    }
    if (next !== reportedRef.current) settle(next);
  };
  const onLanesScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    report(event.nativeEvent.contentOffset.x);
  };
  const onSelectLane = (index: number) => {
    const next = Math.min(last, Math.max(0, index));
    goingRef.current = next === reportedRef.current ? null : next;
    settle(next);
    scrollRef.current?.scrollTo({ x: next * step, y: 0, animated: true });
  };
  const onLaneScroll = (index: number, event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    laneOffsets.current[index] = y;
    if (index === reportedRef.current) shellRef.current.homeScrollY.value = y;
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // The app pager is off on this page, so pulling left from the last lane moves to
        // Environments, the way Kanban hands a right pull from its first column back.
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          atLastRef.current &&
          gesture.dx < -12 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx < -50 || gesture.vx < -0.4) shellRef.current.goTo(1);
        },
      }),
    [],
  );

  const openAgent = useCallback(
    (machineId: string, address: string) => {
      nav.agent({ environment: machineId, terminal: address });
    },
    [nav],
  );

  const openCallout = useCallback((machineId: string, id: number) => {
    setSelected({ machineId, id });
  }, []);

  const selectedCallout = useMemo(() => {
    if (!selected) return null;
    const machine = callouts.machines.find(
      (entry) => entry.machineId === selected.machineId,
    );
    const callout = machine?.callouts.find((entry) => entry.id === selected.id);
    return callout ? { machineId: selected.machineId, callout } : null;
  }, [callouts, selected]);

  const needsEntries = useMemo(
    () => [
      ...data.decisions.map((item) => ({
        key: `dec:${item.machineId}:${item.callout.id}`,
        node: (
          <DecisionCard
            machineId={item.machineId}
            machineName={item.machineName}
            callout={item.callout}
            online={item.online}
            onPress={() =>
              openCallout(item.machineId, item.callout.id)
            }
          />
        ),
      })),
      ...data.waiting.map((agent) => ({
        key: `wait:${agent.key}`,
        node: (
          <WaitingCard
            agent={agent}
            now={now}
            onPress={() => openAgent(agent.machineId, agent.address)}
          />
        ),
      })),
    ],
    [data.decisions, data.waiting, now, openAgent, openCallout],
  );

  const readEntries = useMemo(
    () => [
      ...data.notes.map((item) => ({
        key: `note:${item.machineId}:${item.callout.id}`,
        node: (first: boolean) => (
          <ReadNoteRow
            item={item}
            first={first}
            now={now}
            onPress={() => openCallout(item.machineId, item.callout.id)}
          />
        ),
      })),
      ...data.readAgents.map((agent) => ({
        key: `read:${agent.key}`,
        node: (first: boolean) => (
          <ReadAgentRow
            agent={agent}
            first={first}
            now={now}
            onPress={() => openAgent(agent.machineId, agent.address)}
          />
        ),
      })),
    ],
    [data.notes, data.readAgents, now, openAgent, openCallout],
  );

  const counts = HOME_SECTIONS.map((entry) => data.counts[entry.key]);
  const laneHeight = Math.max(0, viewportHeight - 10);

  const lanes: ReactNode[] = [
    needsEntries.length > 0 ? (
      needsEntries.map((entry) => <View key={entry.key}>{entry.node}</View>)
    ) : (
      <EmptyCard text="Nothing is waiting on you." />
    ),
    data.stalled.length > 0 ? (
      <View style={styles.card}>
        {data.stalled.map((agent, index) => (
          <StalledRow
            key={agent.key}
            agent={agent}
            first={index === 0}
            now={now}
            onPress={() => openAgent(agent.machineId, agent.address)}
          />
        ))}
      </View>
    ) : (
      <EmptyCard text="Nothing has stalled." />
    ),
    readEntries.length > 0 ? (
      <View style={styles.card}>
        {readEntries.map((entry, index) => (
          <View key={entry.key}>{entry.node(index === 0)}</View>
        ))}
      </View>
    ) : (
      <EmptyCard text="Nothing new to read." />
    ),
    data.running.length > 0 ? (
      <View style={styles.card}>
        {data.running.map((agent, index) => (
          <RunningRow
            key={agent.key}
            agent={agent}
            first={index === 0}
            onPress={() => openAgent(agent.machineId, agent.address)}
          />
        ))}
      </View>
    ) : (
      <EmptyCard text="No agents are working." />
    ),
  ];

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <LaneBar counts={counts} activeIndex={activeIndex} onSelect={onSelectLane} />

      <View style={styles.lanesRoot} {...panResponder.panHandlers}>
        <ScrollView
          ref={scrollRef}
          horizontal
          style={styles.lanes}
          contentContainerStyle={styles.lanesContent}
          onLayout={(event: LayoutChangeEvent) =>
            setViewportHeight(event.nativeEvent.layout.height)
          }
          onScroll={onLanesScroll}
          scrollEventThrottle={16}
          onScrollBeginDrag={() => {
            goingRef.current = null;
          }}
          onMomentumScrollEnd={onLanesScroll}
          snapToInterval={step}
          decelerationRate="fast"
          showsHorizontalScrollIndicator={false}
        >
          {HOME_SECTIONS.map((section, index) => (
            <View key={section.key} style={{ width: laneWidth, height: laneHeight }}>
              <View style={styles.sect}>
                <Text style={styles.sectTitle} numberOfLines={1}>
                  {section.title}
                </Text>
                <Text style={styles.sectCount}>{counts[index]}</Text>
              </View>
              <ScrollView
                style={styles.body}
                contentContainerStyle={styles.bodyContent}
                onScroll={(event) => onLaneScroll(index, event)}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
              >
                {lanes[index]}
              </ScrollView>
            </View>
          ))}
        </ScrollView>
      </View>

      {selectedCallout ? (
        <CalloutSheet
          key={`${selectedCallout.machineId}:${selectedCallout.callout.id}`}
          machineId={selectedCallout.machineId}
          callout={selectedCallout.callout}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  lanesRoot: {
    flex: 1,
    minHeight: 0,
  },
  lanes: {
    flex: 1,
    minHeight: 0,
  },
  lanesContent: {
    paddingTop: 10,
    paddingHorizontal: EDGE,
    gap: GAP,
  },
  sect: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginTop: 8,
    marginHorizontal: 2,
    marginBottom: 10,
  },
  sectTitle: {
    flexShrink: 1,
    fontFamily: fontFamilies.semiBold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.2,
    color: rd.text,
  },
  sectCount: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: -0.2,
    color: rd.faint,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    // Room for the floating dock.
    paddingBottom: 110,
    gap: 8,
  },
  card: {
    borderRadius: rdRadii.card,
    backgroundColor: rd.card,
    overflow: 'hidden',
  },
});
