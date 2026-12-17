import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import type { Terminal } from '../../core/protocol.ts';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fontFamilies, rd } from '../../ui/index';
import { useCountOverlay } from '../../ui/page';
import { cardAgent } from './agent.ts';
import type { LaneColumn } from './Lanes';
import { CardTile } from './CardTile';
import type { BoardModel } from './graph.ts';
import { cardMatches, waitingOn } from './model.ts';
import type { CardSummary } from './types.ts';

// CSS `ease`, for transitions in the mock with no named curve.
const cssEase = [0.25, 0.1, 0.25, 1] as const;
const CLIP_EASE = [0.3, 0.7, 0.2, 1] as const;

function SearchGlyph({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={11} cy={11} r={6.5} stroke={rd.dim} strokeWidth={2} />
      <Path d="M16 16l4 4" stroke={rd.dim} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export interface SearchOverlayProps {
  open: boolean;
  origin: { x: number; y: number };
  boardName: string;
  columns: LaneColumn[];
  model: BoardModel;
  terminals: Map<string, Terminal>;
  onOpenCard: (card: CardSummary) => void;
  onClose: () => void;
}

/** The search icon's full-screen overlay: it grows from the icon and results group by column. */
export function SearchOverlay({
  open,
  origin,
  boardName,
  columns,
  model,
  terminals,
  onOpenCard,
  onClose,
}: SearchOverlayProps) {
  useCountOverlay(open);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const progress = useSharedValue(0);
  const headMotion = useSharedValue(-8);
  const headOpacity = useSharedValue(0);
  const ox = useSharedValue(origin.x);
  const oy = useSharedValue(origin.y);
  const maxRadius = 1.5 * Math.sqrt((width * width + height * height) / 2);

  useEffect(() => {
    ox.value = origin.x;
    oy.value = origin.y;
  }, [origin.x, origin.y, ox, oy]);

  useEffect(() => {
    if (!open) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onCloseRef.current();
      return true;
    });
    return () => subscription.remove();
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery('');
      progress.value = 0;
      progress.value = withTiming(1, {
        duration: 420,
        easing: Easing.bezier(...CLIP_EASE),
      });
      headMotion.value = withDelay(
        120,
        withTiming(0, { duration: 300, easing: Easing.bezier(...cssEase) }),
      );
      headOpacity.value = withDelay(
        120,
        withTiming(1, { duration: 250, easing: Easing.bezier(...cssEase) }),
      );
      const timer = setTimeout(() => inputRef.current?.focus(), 260);
      return () => clearTimeout(timer);
    }
    inputRef.current?.blur();
    progress.value = withTiming(0, {
      duration: 420,
      easing: Easing.bezier(...CLIP_EASE),
    });
    headMotion.value = withDelay(
      120,
      withTiming(-8, { duration: 300, easing: Easing.bezier(...cssEase) }),
    );
    headOpacity.value = withDelay(
      120,
      withTiming(0, { duration: 250, easing: Easing.bezier(...cssEase) }),
    );
    return undefined;
  }, [open, progress, headMotion, headOpacity]);

  const windowStyle = useAnimatedStyle(() => {
    const radius = progress.value * maxRadius;
    return {
      position: 'absolute',
      left: ox.value - radius,
      top: oy.value - radius,
      width: radius * 2,
      height: radius * 2,
      borderRadius: radius,
      overflow: 'hidden',
    };
  });

  const contentStyle = useAnimatedStyle(() => {
    const radius = progress.value * maxRadius;
    return {
      position: 'absolute',
      left: radius - ox.value,
      top: radius - oy.value,
      width,
      height,
    };
  });

  const headStyle = useAnimatedStyle(() => ({
    opacity: headOpacity.value,
    transform: [{ translateY: headMotion.value }],
  }));

  const trimmed = query.trim();
  const groups = useMemo(
    () =>
      columns
        .map((column) => ({
          column,
          cards: column.cards.filter((card) =>
            cardMatches(card, trimmed, cardAgent(card.agent, terminals)?.title ?? null),
          ),
        }))
        .filter((group) => group.cards.length > 0),
    [columns, trimmed, terminals],
  );
  const noHits = trimmed.length > 0 && groups.length === 0;
  const hint = !trimmed
    ? `Search ${boardName} by title, card number or agent.`
    : noHits
      ? `No cards match \u201c${trimmed}\u201d.`
      : null;

  return (
    <View
      style={styles.overlay}
      pointerEvents={open ? 'auto' : 'none'}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
    >
      <Animated.View style={windowStyle}>
        <Animated.View style={[styles.screen, { paddingTop: insets.top + 4 }, contentStyle]}>
          <Animated.View style={[styles.header, headStyle]}>
            <View style={styles.field}>
              <SearchGlyph size={18} />
              <TextInput
                ref={inputRef}
                style={styles.input}
                value={query}
                onChangeText={setQuery}
                placeholder="Search cards"
                placeholderTextColor={rd.faint}
                autoComplete="off"
                autoCorrect={false}
                underlineColorAndroid="transparent"
              />
            </View>
            <Pressable
              style={styles.cancel}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </Animated.View>
          <ScrollView
            style={styles.results}
            contentContainerStyle={styles.resultsContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {hint ? (
              <Text style={styles.hint}>{hint}</Text>
            ) : (
              groups.map(({ column, cards }) => (
                <View key={column.id}>
                  <View style={styles.groupHead}>
                    <View style={[styles.groupDot, { backgroundColor: column.color }]} />
                    <Text style={styles.groupName}>{column.name}</Text>
                  </View>
                  <View style={styles.groupCards}>
                    {cards.map((card) => (
                      <CardTile
                        key={card.id}
                        card={card}
                        color={column.color}
                        agent={cardAgent(card.agent, terminals)}
                        waiting={waitingOn(model, card.id)}
                        showAgent={!column.done}
                        onPress={onOpenCard}
                      />
                    ))}
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
  },
  screen: {
    backgroundColor: '#0d0e18',
    paddingTop: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  field: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    height: 46,
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: '#1b1c2b',
  },
  input: {
    flex: 1,
    minWidth: 0,
    padding: 0,
    fontFamily: fontFamilies.medium,
    fontSize: 15.5,
    lineHeight: 21,
    color: rd.text,
  },
  cancel: {
    paddingHorizontal: 2,
  },
  cancelText: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 19,
    color: rd.text,
  },
  results: {
    flex: 1,
  },
  resultsContent: {
    paddingTop: 6,
    paddingBottom: 40,
    paddingHorizontal: 14,
  },
  hint: {
    marginTop: 22,
    marginBottom: 22,
    marginHorizontal: 4,
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: rd.dim,
  },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 18,
    marginBottom: 10,
    marginHorizontal: 2,
  },
  groupDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  groupName: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    lineHeight: 19,
    color: rd.text,
  },
  groupCards: {
    gap: 8,
  },
});
