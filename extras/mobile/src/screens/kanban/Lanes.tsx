import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';

import { useShell } from '../../app/shell';
import type { Terminal } from '../../core/protocol.ts';
import { fontFamilies, rd } from '../../ui/index';
import { cardAgent } from './agent.ts';
import { cardCountText } from './board.ts';
import { CardTile } from './CardTile';
import type { BoardModel } from './graph.ts';
import { cardsByPriority, waitingOn } from './model.ts';
import type { CardSummary } from './types.ts';

export interface LaneColumn {
  id: number;
  name: string;
  done: boolean;
  color: string;
  cards: CardSummary[];
}

export interface LanesProps {
  columns: LaneColumn[];
  model: BoardModel;
  terminals: Map<string, Terminal>;
  onOpenCard: (card: CardSummary) => void;
  onCardFeatures?: (card: CardSummary) => void;
}

const GAP = 14;
const EDGE = 14;
const COLUMN_INSET = 30;

/** The mock's 390 wide phone gives a 332 wide column: content width minus 30. */
export function columnWidthFor(width: number): number {
  return width - EDGE * 2 - COLUMN_INSET;
}

export function Lanes({ columns, model, terminals, onOpenCard, onCardFeatures }: LanesProps) {
  const shell = useShell();
  const shellRef = useRef(shell);
  shellRef.current = shell;
  const { width } = useWindowDimensions();
  const columnWidth = columnWidthFor(width);
  const step = columnWidth + GAP;
  const initialIndex = columns.length > 1 ? 1 : 0;
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [initialOffset] = useState(initialIndex * step);
  const [viewportHeight, setViewportHeight] = useState(0);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const reportedRef = useRef(initialIndex);
  const goingRef = useRef<number | null>(null);
  const atFirstRef = useRef(initialIndex === 0);

  const last = Math.max(0, columns.length - 1);
  const sorted = useMemo(
    () => columns.map((column) => ({ ...column, cards: cardsByPriority(column.cards) })),
    [columns],
  );

  const report = (offsetX: number) => {
    const next = Math.min(last, Math.max(0, Math.round(offsetX / step)));
    if (goingRef.current !== null) {
      if (next !== goingRef.current) return;
      goingRef.current = null;
      reportedRef.current = next;
      atFirstRef.current = next === 0;
      setActiveIndex(next);
      return;
    }
    if (next !== reportedRef.current) {
      reportedRef.current = next;
      atFirstRef.current = next === 0;
      setActiveIndex(next);
    }
  };
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    report(event.nativeEvent.contentOffset.x);
  };
  const onTab = (index: number) => {
    const next = Math.min(last, Math.max(0, index));
    if (next === reportedRef.current) {
      goingRef.current = null;
      atFirstRef.current = next === 0;
      setActiveIndex(next);
      scrollRef.current?.scrollTo({ x: next * step, y: 0, animated: true });
      return;
    }
    reportedRef.current = next;
    goingRef.current = next;
    atFirstRef.current = next === 0;
    setActiveIndex(next);
    scrollRef.current?.scrollTo({ x: next * step, y: 0, animated: true });
  };

  useEffect(() => {
    if (activeIndex <= last) return;
    reportedRef.current = last;
    goingRef.current = null;
    atFirstRef.current = last === 0;
    setActiveIndex(last);
  }, [activeIndex, last]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // Pulling right from the first column hands the swipe to Environments.
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          atFirstRef.current &&
          gesture.dx > 12 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx > 50 || gesture.vx > 0.4) shellRef.current.goTo(2);
        },
      }),
    [],
  );

  const onViewportLayout = (event: LayoutChangeEvent) => {
    setViewportHeight(event.nativeEvent.layout.height);
  };
  const columnHeight = Math.max(0, viewportHeight - 10);

  return (
    <View style={styles.root} {...panResponder.panHandlers}>
      <ScrollView
        ref={scrollRef}
        horizontal
        style={styles.columnsScroll}
        contentContainerStyle={styles.columnsContent}
        onLayout={onViewportLayout}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => {
          goingRef.current = null;
        }}
        onMomentumScrollEnd={onScroll}
        contentOffset={{ x: initialOffset, y: 0 }}
        snapToInterval={step}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
      >
        {sorted.map((column, index) => (
          <View key={column.id} style={{ width: columnWidth, height: columnHeight }}>
            <Pressable
              style={[
                styles.tab,
                { borderBottomColor: index === activeIndex ? column.color : 'rgba(255,255,255,0.06)' },
              ]}
              onPress={() => onTab(index)}
              accessibilityRole="button"
              accessibilityLabel={`${column.name}, ${cardCountText(column.cards.length)}`}
              accessibilityState={{ selected: index === activeIndex }}
            >
              <View style={styles.tabNameRow}>
                <View style={[styles.tabDot, { backgroundColor: column.color }]} />
                <Text
                  style={[styles.tabName, { color: index === activeIndex ? rd.text : rd.dim }]}
                  numberOfLines={1}
                >
                  {column.name}
                </Text>
              </View>
              <Text style={styles.tabCount}>{cardCountText(column.cards.length)}</Text>
            </Pressable>
            <ScrollView
              style={styles.columnScroll}
              contentContainerStyle={styles.columnContent}
              showsVerticalScrollIndicator={false}
            >
              {column.cards.length ? (
                column.cards.map((card) => (
                  <CardTile
                    key={card.id}
                    card={card}
                    color={column.color}
                    agent={cardAgent(card.agent, terminals)}
                    waiting={waitingOn(model, card.id)}
                    showAgent={!column.done}
                    onPress={onOpenCard}
                    onFeatures={onCardFeatures}
                  />
                ))
              ) : (
                <Text style={styles.empty}>No cards here.</Text>
              )}
            </ScrollView>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
  },
  // Each column's name sits on top of its own lane, so it moves with the cards.
  tab: {
    paddingTop: 6,
    paddingBottom: 9,
    paddingHorizontal: 2,
    marginBottom: 8,
    borderBottomWidth: 2,
  },
  tabNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  tabDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    flexShrink: 0,
  },
  tabName: {
    flexShrink: 1,
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    lineHeight: 19,
  },
  tabCount: {
    marginTop: 3,
    paddingLeft: 16,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  columnsScroll: {
    flex: 1,
    minHeight: 0,
  },
  columnsContent: {
    paddingTop: 10,
    paddingHorizontal: 14,
    gap: GAP,
  },
  columnScroll: {
    flex: 1,
  },
  columnContent: {
    paddingBottom: 110,
    gap: 8,
  },
  empty: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: rd.card,
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 18,
    color: rd.dim,
  },
});
