import { useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';

import {
  BACKGROUNDS,
  getBackground,
  setBackground,
  useBackground,
} from '../../app/background-store';
import { useNav } from '../../app/routes';
import { Screen, colors, fontFamilies, rd, rdRadii, usePageInsets } from '../../ui';
import { BackgroundCanvas } from '../../ui/background/BackgroundCanvas';
import { PageHeader, pageStyles } from '../pairing/parts';

const CARD_WIDTH = 200;
const CARD_HEIGHT = 300;
const CARD_GAP = 12;
const STEP = CARD_WIDTH + CARD_GAP;
// The previews are small and five of them run at once, so they draw fewer pixels.
const PREVIEW_DENSITY = 0.75;

function indexAt(offsetX: number): number {
  return Math.min(BACKGROUNDS.length - 1, Math.max(0, Math.round(offsetX / STEP)));
}

/** Settings, with one section: the background, picked from a carousel of live previews. */
export function SettingsScreen() {
  const insets = usePageInsets();
  const nav = useNav();
  const { width, height } = useWindowDimensions();
  const background = useBackground();

  const [startIndex] = useState(() =>
    Math.max(
      0,
      BACKGROUNDS.findIndex((entry) => entry.id === getBackground()),
    ),
  );
  // The card in the middle of the carousel, followed while it scrolls.
  const [middle, setMiddle] = useState(startIndex);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const placedRef = useRef(false);

  // Each card can reach the middle, the first and last included.
  const sidePadding = Math.max(0, (width - CARD_WIDTH) / 2);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = indexAt(event.nativeEvent.contentOffset.x);
    setMiddle((previous) => (previous === next ? previous : next));
  };

  const settle = (offsetX: number) => {
    const next = indexAt(offsetX);
    setMiddle(next);
    setBackground(BACKGROUNDS[next].id);
  };

  const onMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    settle(event.nativeEvent.contentOffset.x);
  };

  // A drag that ends without a fling and already on a card doesn't always send a momentum end.
  const onDragEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, velocity } = event.nativeEvent;
    const still = !velocity || Math.abs(velocity.x) < 0.01;
    const onCard = Math.abs(contentOffset.x - indexAt(contentOffset.x) * STEP) < 1;
    if (still && onCard) settle(contentOffset.x);
  };

  // Opens on the stored choice without animating. contentOffset covers iOS; the first
  // content size change places it where contentOffset isn't honoured.
  const onContentSizeChange = () => {
    if (placedRef.current) return;
    placedRef.current = true;
    scrollRef.current?.scrollTo({ x: startIndex * STEP, y: 0, animated: false });
  };

  const onPressCard = (index: number) => {
    if (index === middle) return;
    setMiddle(index);
    // A scroll started from code doesn't send a momentum end on every platform, so the
    // choice is made here rather than when the carousel settles.
    setBackground(BACKGROUNDS[index].id);
    scrollRef.current?.scrollTo({ x: index * STEP, y: 0, animated: true });
  };

  return (
    <View style={pageStyles.root}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <BackgroundCanvas id={background} width={width} height={height} />
      </View>
      <Screen backdrop={false} scrim={false} style={styles.transparent}>
        <PageHeader
          title="Settings"
          onBack={nav.back}
          topInset={insets.paddingTop}
          transparent
        />
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.paddingBottom }]}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.section} accessibilityRole="header">
            Background
          </Text>
          <ScrollView
            ref={scrollRef}
            horizontal
            contentOffset={{ x: startIndex * STEP, y: 0 }}
            onContentSizeChange={onContentSizeChange}
            contentContainerStyle={[styles.carousel, { paddingHorizontal: sidePadding }]}
            snapToInterval={STEP}
            decelerationRate="fast"
            disableIntervalMomentum
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={onScroll}
            onScrollEndDrag={onDragEnd}
            onMomentumScrollEnd={onMomentumEnd}
          >
            {BACKGROUNDS.map((entry, index) => {
              const selected = index === middle;
              return (
                <Pressable
                  key={entry.id}
                  style={styles.slide}
                  onPress={() => onPressCard(index)}
                  accessibilityRole="button"
                  accessibilityLabel={entry.name}
                  accessibilityState={{ selected }}
                >
                  <View style={styles.preview}>
                    <BackgroundCanvas
                      id={entry.id}
                      width={CARD_WIDTH}
                      height={CARD_HEIGHT}
                      density={PREVIEW_DENSITY}
                    />
                    <View
                      style={[styles.frame, selected ? styles.frameSelected : null]}
                      pointerEvents="none"
                    />
                  </View>
                  <Text style={styles.name} numberOfLines={1}>
                    {entry.name}
                  </Text>
                  <Text style={styles.text}>{entry.text}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </ScrollView>
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  transparent: {
    backgroundColor: 'transparent',
  },
  content: {
    paddingTop: 8,
  },
  // The same size and colour as the lane titles on Agents and Callouts.
  section: {
    marginTop: 8,
    marginHorizontal: 16,
    marginBottom: 12,
    fontFamily: fontFamilies.semiBold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.2,
    color: rd.text,
  },
  carousel: {
    gap: CARD_GAP,
    paddingBottom: 4,
  },
  slide: {
    width: CARD_WIDTH,
  },
  preview: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    borderRadius: rdRadii.card,
    overflow: 'hidden',
  },
  frame: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: rdRadii.card,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  frameSelected: {
    borderColor: colors.accentLine,
  },
  name: {
    marginTop: 10,
    textAlign: 'center',
    fontFamily: fontFamilies.semiBold,
    fontSize: 14,
    lineHeight: 19,
    color: rd.text,
  },
  text: {
    marginTop: 2,
    paddingHorizontal: 6,
    textAlign: 'center',
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.dim,
  },
});
