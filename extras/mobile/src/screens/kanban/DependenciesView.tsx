import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import {
  Icon,
  colors,
  fontFamilies,
  minTouch,
  radii,
  spacing,
  typography,
  usePageInsets,
} from '../../ui/index';
import { PRIORITIES, linkedTo, rankOf, type BoardCard, type BoardModel } from './graph.ts';
import { PRIORITY_SECTION_COLORS, isFirstWork, priorityName } from './model.ts';
import { NODE, canvasOf, type TreeJoin, type TreeLine, type TreeNode } from './tree.ts';

const SMALLEST = 0.25;
const LARGEST = 2;
const READABLE = 0.65; // below this the first view starts on the first tree instead
const SHADE = 28;
const KEEP = 72; // how much of the canvas always stays in view
const EDGE = 1; // room for half a line's thickness
const GLIDE = { duration: 320, easing: Easing.out(Easing.cubic) };

const LINE = '#6f6f99';
const FADED = 0.22;

type Part = TreeLine['parts'][number];

const LinePart = memo(function LinePart({ part, color, end }: { part: Part; color: string; end: boolean }) {
  const left = Math.min(part.x1, part.x2) - 5 - EDGE;
  const width = Math.abs(part.x2 - part.x1) + 10 + EDGE * 2;
  const height = part.y2 - part.y1;
  const x1 = part.x1 - left;
  const x2 = part.x2 - left;
  const tip = height - EDGE;
  const half = height / 2;
  return (
    <Svg style={[styles.piece, { left, top: part.y1 }]} width={width} height={height} pointerEvents="none">
      <Path
        d={`M${x1} 0C${x1} ${half} ${x2} ${half} ${x2} ${end ? tip : height}`}
        stroke={color}
        strokeWidth={1.75}
        fill="none"
      />
      {end ? (
        <Path
          d={`M${x2 - 4} ${tip - 6}L${x2} ${tip}L${x2 + 4} ${tip - 6}`}
          stroke={color}
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ) : null}
    </Svg>
  );
});

const Join = memo(function Join({ join }: { join: TreeJoin }) {
  const width = join.x2 - join.x1;
  return (
    <Svg style={[styles.piece, { left: join.x1, top: join.y - 1 }]} width={width} height={2} pointerEvents="none">
      <Path d={`M0 1H${width}`} stroke={colors.accent} strokeWidth={2} strokeDasharray="3 3" />
    </Svg>
  );
});

const Node = memo(function Node({
  node,
  first,
  lit,
  faded,
  disabled,
  onOpen,
  onFocus,
}: {
  node: TreeNode;
  first: boolean;
  lit: boolean;
  faded: boolean;
  disabled: boolean;
  onOpen: (card: BoardCard) => void;
  onFocus: (id: string) => void;
}) {
  const { card } = node;
  const rank = rankOf(card);
  return (
    <Pressable
      style={({ pressed }) => [
        styles.node,
        { left: node.x, top: node.y },
        lit ? styles.nodeLit : null,
        faded ? styles.faded : pressed ? styles.pressed : null,
      ]}
      onPress={() => {
        if (!disabled) onOpen(card);
      }}
      onLongPress={() => onFocus(card.id)}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${card.id} ${card.title}`}
    >
      <Text style={styles.nodeTitle} numberOfLines={3}>
        {card.title}
      </Text>
      <View style={styles.nodeMeta}>
        <View style={[styles.dot, first ? styles.dotFirst : null]} />
        <Text style={styles.nodeText}>{card.id}</Text>
        {rank < PRIORITIES.length ? (
          <Text style={[styles.nodeText, { color: PRIORITY_SECTION_COLORS[rank] ?? colors.muted }]}>
            {priorityName(rank)}
          </Text>
        ) : null}
        <Text style={[styles.nodeText, styles.nodeColumn]} numberOfLines={1}>
          {card.column}
        </Text>
      </View>
    </Pressable>
  );
});

export interface DependenciesViewProps {
  /** Where the page's header ends. */
  top: number;
  model: BoardModel;
  canEdit: boolean;
  onOpenCard: (card: BoardCard) => void;
}

export function DependenciesView({ top, model, canEdit, onOpenCard }: DependenciesViewProps) {
  const insets = usePageInsets();
  const canvas = useMemo(() => canvasOf(model), [model]);
  const note = !model.cards.length
    ? 'No cards'
    : canvas.lines.length + canvas.joins.length === 0
      ? 'No dependencies yet. Open a card to choose what it needs.'
      : null;
  const [focus, setFocus] = useState<string | null>(null);
  const linked = useMemo(
    () => (focus && model.byId.has(focus) ? linkedTo(model, focus) : null),
    [focus, model],
  );

  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const scale = useSharedValue(1);
  const shown = useSharedValue(0);
  const size = useSharedValue({ width: 0, height: 0 });
  const area = useSharedValue({ width: 0, top: 0, bottom: 0 });
  const smallest = useSharedValue(SMALLEST);
  const placed = useRef(false);
  const [view, setView] = useState({ width: 0, height: 0 });

  // The part of the page the header and the tab bar leave free.
  const free = {
    width: view.width - spacing.screenEdge * 2,
    top: top + (note ? 48 : spacing.x8),
    height: view.height - top - (note ? 48 : spacing.x8) - insets.paddingBottom,
  };
  const whole = Math.min(1, free.width / canvas.width, free.height / canvas.height);

  const place = (everything: boolean) => {
    const readable = everything || whole >= READABLE;
    const next = readable ? whole : 0.85;
    const centred = (view.width - canvas.width * next) / 2;
    return {
      scale: next,
      x: readable || centred >= 0 ? centred : view.width / 2 - canvas.startX * next,
      y: everything ? free.top + (free.height - canvas.height * next) / 2 : free.top,
    };
  };

  useLayoutEffect(() => {
    size.value = { width: canvas.width, height: canvas.height };
    if (view.width === 0) return;
    smallest.value = Math.min(SMALLEST, whole);
    area.value = { width: view.width, top: free.top, bottom: view.height - insets.paddingBottom };
    // Only the first time, so a change on the board doesn't move the view.
    if (placed.current) return;
    placed.current = true;
    const start = place(false);
    x.value = start.x;
    y.value = start.y;
    scale.value = start.scale;
    shown.value = withTiming(1, GLIDE);
  });

  const limits = () => {
    'worklet';
    return {
      x: [KEEP - size.value.width * scale.value, area.value.width - KEEP] as [number, number],
      y: [
        area.value.top + KEEP - size.value.height * scale.value,
        area.value.bottom - KEEP,
      ] as [number, number],
    };
  };
  const moveTo = (nextX: number, nextY: number) => {
    'worklet';
    const limit = limits();
    x.value = Math.min(limit.x[1], Math.max(limit.x[0], nextX));
    y.value = Math.min(limit.y[1], Math.max(limit.y[0], nextY));
  };

  const pan = usePanGesture({
    averageTouches: true,
    onBegin: () => {
      'worklet';
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(scale);
    },
    onUpdate: (event) => {
      'worklet';
      moveTo(x.value + event.changeX, y.value + event.changeY);
    },
    onDeactivate: (event) => {
      'worklet';
      const limit = limits();
      x.value = withDecay({ velocity: event.velocityX, clamp: limit.x });
      y.value = withDecay({ velocity: event.velocityY, clamp: limit.y });
    },
  });
  const pinch = usePinchGesture({
    onUpdate: (event) => {
      'worklet';
      const next = Math.min(LARGEST, Math.max(smallest.value, scale.value * event.scaleChange));
      const by = next / scale.value;
      scale.value = next;
      // The point between the fingers stays under them.
      moveTo(event.focalX - (event.focalX - x.value) * by, event.focalY - (event.focalY - y.value) * by);
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch);

  const world = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { scale: scale.value * (0.94 + 0.06 * shown.value) },
    ],
  }));

  const showAll = () => {
    const next = place(true);
    setFocus(null);
    x.value = withTiming(next.x, GLIDE);
    y.value = withTiming(next.y, GLIDE);
    scale.value = withTiming(next.scale, GLIDE);
  };
  const onFocus = useCallback((id: string) => setFocus((now) => (now === id ? null : id)), []);
  const onViewLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setView({ width, height });
  };

  return (
    <View style={styles.page}>
      <GestureDetector gesture={gesture}>
        <View style={styles.window} onLayout={onViewLayout} collapsable={false}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setFocus(null)} accessible={false} />
          <Animated.View
            style={[styles.world, { width: canvas.width, height: canvas.height }, world]}
            pointerEvents="box-none"
          >
            {canvas.lines.map((line) => {
              const lit = linked?.has(line.before) && linked.has(line.after);
              return (
                <View
                  key={`${line.before}>${line.after}`}
                  style={[styles.layer, linked && !lit ? styles.faded : null]}
                  pointerEvents="none"
                >
                  {line.parts.map((part, i) => (
                    <LinePart
                      key={i}
                      part={part}
                      color={lit ? colors.accent : LINE}
                      end={i === line.parts.length - 1}
                    />
                  ))}
                </View>
              );
            })}
            {canvas.joins.map((join) => (
              <View
                key={`${join.a}+${join.b}`}
                style={[styles.layer, linked && !(linked.has(join.a) && linked.has(join.b)) ? styles.faded : null]}
                pointerEvents="none"
              >
                <Join join={join} />
              </View>
            ))}
            {canvas.loose ? (
              <Text style={[styles.loose, { left: canvas.loose.x, top: canvas.loose.y }]}>
                No dependencies
              </Text>
            ) : null}
            {canvas.nodes.map((node) => (
              <Node
                key={node.card.id}
                node={node}
                first={isFirstWork(model, node.card.id)}
                lit={Boolean(linked?.has(node.card.id))}
                faded={Boolean(linked && !linked.has(node.card.id))}
                disabled={!canEdit}
                onOpen={onOpenCard}
                onFocus={onFocus}
              />
            ))}
          </Animated.View>
        </View>
      </GestureDetector>

      <View style={styles.shade} pointerEvents="none">
        <View style={[styles.shadeSolid, { height: top - spacing.x12 }]} />
        <Svg width="100%" height={SHADE}>
          <Defs>
            <LinearGradient id="tree-shade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.background} stopOpacity={0.94} />
              <Stop offset="1" stopColor={colors.background} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#tree-shade)" />
        </Svg>
      </View>
      {note ? <Text style={[styles.empty, { top }]}>{note}</Text> : null}

      {model.cards.length > 0 ? (
        <Pressable
          style={({ pressed }) => [
            styles.fit,
            { bottom: insets.paddingBottom },
            pressed ? styles.pressed : null,
          ]}
          onPress={showAll}
          accessibilityRole="button"
          accessibilityLabel="Show everything"
        >
          <Icon name="fit" size={20} color={colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
  },
  window: {
    flex: 1,
    overflow: 'hidden',
  },
  world: {
    position: 'absolute',
    left: 0,
    top: 0,
    transformOrigin: [0, 0, 0],
  },
  layer: {
    position: 'absolute',
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
  },
  piece: {
    position: 'absolute',
  },
  node: {
    position: 'absolute',
    width: NODE.width,
    height: NODE.height,
    padding: 12,
    justifyContent: 'space-between',
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    backgroundColor: '#14172d',
  },
  nodeLit: {
    borderColor: colors.accent,
  },
  faded: {
    opacity: FADED,
  },
  pressed: {
    opacity: 0.75,
  },
  nodeTitle: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  nodeMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.dim,
  },
  dotFirst: {
    borderColor: colors.working,
    backgroundColor: colors.working,
  },
  nodeText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.dim,
  },
  nodeColumn: {
    flex: 1,
    textAlign: 'right',
  },
  loose: {
    ...typography.label,
    position: 'absolute',
    color: colors.muted,
  },
  shade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  shadeSolid: {
    backgroundColor: colors.background,
    opacity: 0.94,
  },
  empty: {
    ...typography.small,
    position: 'absolute',
    left: spacing.screenEdge,
    right: spacing.screenEdge,
  },
  fit: {
    position: 'absolute',
    right: spacing.screenEdge,
    width: minTouch + 4,
    height: minTouch + 4,
    borderRadius: radii.button,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.raised,
    borderWidth: 1,
    borderColor: colors.sheetBorder,
  },
});
