import { memo, useCallback, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { Terminal } from '../../core/protocol.ts';
import { colors, spacing, typography, usePageInsets } from '../../ui/index';
import { agentView } from './agent.ts';
import { CardTile } from './CardTile';
import type { BoardModel } from './graph.ts';
import { afterLabel } from './model.ts';
import type { CardSummary } from './types.ts';

export interface Lane {
  key: string;
  label: string;
  cards: CardSummary[];
}

export interface LanesProps {
  lanes: Lane[];
  index: number;
  onIndex: (index: number) => void;
  /** Where the header ends when it is fully shown. */
  top: number;
  /** How far the header is pushed up, from 0 to `hideBy`. */
  hidden: SharedValue<number>;
  hideBy: number;
  model: BoardModel;
  showColumn: boolean;
  emptyText: string;
  terminals: Map<string, Terminal>;
  canEdit: boolean;
  onOpenCard: (card: CardSummary) => void;
  onMoveCard: (card: CardSummary) => void;
}

const GAP = 10;
const PEEK = 22; // how much of the next column shows at the edge

interface LaneListProps extends Pick<
  LanesProps,
  'top' | 'hidden' | 'hideBy' | 'model' | 'showColumn' | 'terminals' | 'canEdit' | 'onOpenCard' | 'onMoveCard'
> {
  lane: Lane;
  at: number;
  width: number;
  /** The column under the finger. It moves the header and the others follow. */
  leader: SharedValue<number>;
}

const LaneList = memo(function LaneList({
  lane,
  at,
  width,
  leader,
  top,
  hidden,
  hideBy,
  model,
  showColumn,
  terminals,
  canEdit,
  onOpenCard,
  onMoveCard,
}: LaneListProps) {
  const insets = usePageInsets();
  const { height } = useWindowDimensions();
  const list = useAnimatedRef<Animated.FlatList<CardSummary>>();
  const offset = useSharedValue(0);

  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      leader.value = at;
    },
    onScroll: (event) => {
      offset.value = event.contentOffset.y;
      if (leader.value === at) hidden.value = Math.min(hideBy, Math.max(0, offset.value));
    },
  });
  // Keeps the top of this column against the header while another one scrolls.
  useAnimatedReaction(
    () => hidden.value,
    (now) => {
      if (leader.value === at || leader.value < 0) return;
      const to = now < hideBy ? now : Math.max(hideBy, offset.value);
      if (Math.abs(to - offset.value) > 0.5) scrollTo(list, 0, to, false);
    },
    [at, hideBy],
  );

  const renderItem = useCallback(
    ({ item }: { item: CardSummary }) => {
      const agent = agentView(item.agent, terminals);
      return (
        <CardTile
          card={item}
          column={showColumn ? model.byId.get(item.id)?.column : undefined}
          waiting={afterLabel(model, item.id)}
          agentName={agent?.live ? agent.name : null}
          agentStatus={agent?.live ? agent.status : null}
          agentLive={Boolean(agent?.live)}
          agentEnded={Boolean(agent && !agent.live)}
          disabled={!canEdit}
          onPress={onOpenCard}
          onLongPress={onMoveCard}
        />
      );
    },
    [canEdit, model, onMoveCard, onOpenCard, showColumn, terminals],
  );

  return (
    <View style={{ width, paddingRight: GAP }}>
      <Animated.FlatList
        ref={list}
        data={lane.cards}
        keyExtractor={(card) => card.id}
        renderItem={renderItem}
        onScroll={onScroll}
        scrollEventThrottle={16}
        ListEmptyComponent={<Text style={styles.empty}>No cards</Text>}
        // Tall enough that even a short column can push the header away.
        contentContainerStyle={{
          paddingTop: top,
          paddingBottom: insets.paddingBottom,
          minHeight: height + hideBy,
        }}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
});

/** Columns of cards side by side. Swipe sideways to change column, up and down inside one. */
export function Lanes({ lanes, index, onIndex, emptyText, top, ...shared }: LanesProps) {
  const screen = useWindowDimensions();
  const single = lanes.length < 2;
  const width = screen.width - spacing.screenEdge * 2 + GAP - (single ? 0 : PEEK);
  const pager = useRef<Animated.ScrollView>(null);
  const across = useSharedValue(index * width);
  const leader = useSharedValue(-1);

  const latest = useRef(onIndex);
  latest.current = onIndex;
  const reached = useRef(index);
  const going = useRef<number | null>(null); // a chosen column the scroll is still on its way to
  const report = useCallback((next: number) => {
    if (going.current !== null && next !== going.current) return;
    going.current = null;
    reached.current = next;
    latest.current(next);
  }, []);
  const last = lanes.length - 1;
  useAnimatedReaction(
    () => Math.min(last, Math.max(0, Math.round(across.value / width))),
    (next, previous) => {
      if (previous !== null && next !== previous) scheduleOnRN(report, next);
    },
    [last, width],
  );
  useEffect(() => {
    if (index === reached.current) return;
    reached.current = index;
    going.current = index;
    pager.current?.scrollTo({ x: index * width, animated: true });
  }, [index, width]);

  // New columns start at the top, so the header has to be there too.
  useEffect(() => {
    shared.hidden.value = withTiming(0, { duration: 200 });
  }, [shared.hidden]);

  const grab = useCallback(
    (at: number) => {
      going.current = null;
      report(at);
    },
    [report],
  );
  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      scheduleOnRN(grab, Math.min(last, Math.max(0, Math.round(across.value / width))));
    },
    onScroll: (event) => {
      across.value = event.contentOffset.x;
    },
  });

  if (!lanes.length) return <Text style={[styles.empty, { marginTop: top }]}>{emptyText}</Text>;
  return (
    <Animated.ScrollView
      ref={pager}
      horizontal
      onScroll={onScroll}
      scrollEventThrottle={16}
      snapToInterval={width}
      disableIntervalMomentum
      decelerationRate="fast"
      contentOffset={{ x: index * width, y: 0 }}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{
        paddingLeft: spacing.screenEdge,
        paddingRight: Math.max(0, screen.width - width - spacing.screenEdge),
      }}
    >
      {lanes.map((lane, at) => (
        <LaneList key={lane.key} lane={lane} at={at} width={width} leader={leader} top={top} {...shared} />
      ))}
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({
  empty: {
    ...typography.small,
    color: colors.dim,
    textAlign: 'center',
    padding: spacing.x24,
  },
});
