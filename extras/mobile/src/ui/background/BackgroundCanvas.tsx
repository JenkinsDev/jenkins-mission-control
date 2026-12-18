import { memo, useEffect, useMemo, useState } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';

import { useInbox } from '../../app/hooks';
import type { BackgroundId } from '../../app/background-store';
import { countStates, MAX_LANTERNS, STATE_ORDER, type StateKey } from './counts';
import { EMPTY_RGB, phasesAt, shaderEffect, STATE_RGB } from './shaders';

/** Where a finger is, as a share of the screen from the top left, and whether it is down. */
export interface BackgroundFinger {
  x: number;
  y: number;
  down: boolean;
}

/** The last tap, where it first touched as a share of the screen from the top left, and when the finger lifted (Date.now()). */
export interface BackgroundTap {
  x: number;
  y: number;
  at: number;
}

export interface BackgroundTouch {
  finger: SharedValue<BackgroundFinger>;
  tap: SharedValue<BackgroundTap>;
}

interface Props {
  id: BackgroundId;
  width: number;
  height: number;
  /** How far down the page is scrolled, 0 to 1. The canvas eases towards it. */
  scroll?: SharedValue<number>;
  /** The sideways drift while swiping between pages, in shader units (the screen is about 1.1 wide). */
  pan?: SharedValue<number>;
  touch?: BackgroundTouch;
  /**
   * Pixels drawn per dp. The light is soft, so the full screen is drawn at 1.5 and scaled up:
   * at the phone's full density the shaders can't keep up with every frame. Small previews
   * can go lower to stay cheap.
   */
  density?: number;
  /**
   * Whether to animate. When false the frame callback stops and the last frame stays on the
   * canvas. Time and the eased values are kept, so it carries on from there when true again.
   */
  active?: boolean;
}

// The mock caps the background's pixel density at 2: its shaders work in those pixels.
const DPR = Math.min(2, PixelRatio.get() || 1);

const STATE_COLS: readonly (readonly number[])[] = STATE_ORDER.map((key) => STATE_RGB[key]);

interface Lantern {
  seed: number;
  x: number;
  y: number;
  col: number[];
}

// Everything the frame callback eases, kept on the UI thread between frames.
interface Motion {
  time: number;
  te: number;
  share: number[];
  present: number;
  energy: number;
  alert: number;
  scroll: number;
  strength: number;
  touchX: number;
  touchY: number;
  lanterns: Record<string, Lantern>;
}

interface Target {
  counts: number[];
  agents: { key: string; state: StateKey }[];
}

// The light the agents' counts ask for: each state's share, whether any agent is counted,
// how fast it moves and how strong the Needs you pulse is.
function wanted(counts: readonly number[]) {
  'worklet';
  const total = counts[0] + counts[1] + counts[2] + counts[3];
  const share = total ? counts.map((c) => c / total) : [0, 0, 0, 0];
  return {
    share,
    present: total ? 1 : 0,
    energy: total ? 0.15 + 0.85 * share[3] : -0.3,
    alert: total ? Math.sqrt(share[0]) : 0,
  };
}

// A steady number from 0 to 100 for an agent, so each lantern keeps its own path.
function seedOf(key: string): number {
  'worklet';
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 1000;
}

function fract(v: number): number {
  'worklet';
  return v - Math.floor(v);
}

function firstMotion(counts: readonly number[]): Motion {
  const w = wanted(counts);
  return {
    time: 0,
    te: 0,
    share: w.share,
    present: w.present,
    energy: w.energy,
    alert: w.alert,
    scroll: 0,
    strength: 0,
    touchX: 0.5,
    touchY: 0.5,
    lanterns: {},
  };
}

type ShaderUniforms = {
  [name: string]: number | readonly number[];
};

// The uniforms every background takes, from the eased values. Agents without a lantern
// yet (before their first frame) are left out.
function uniformsFor(
  m: Motion,
  agents: readonly { key: string; state: StateKey }[],
  w: number,
  h: number,
  k: number,
  pan: number,
  tap: BackgroundTap | undefined,
): ShaderUniforms {
  'worklet';
  const ax = w / h;
  const agentData = new Array<number>(MAX_LANTERNS * 4).fill(0);
  const agentCol = new Array<number>(MAX_LANTERNS * 3).fill(0);
  let count = 0;
  agents.forEach((agent, i) => {
    const lantern = m.lanterns[agent.key];
    if (!lantern || count >= MAX_LANTERNS) return;
    const depth = 0.6 + (i % 3) * 0.25;
    agentData[count * 4] = lantern.x * ax;
    agentData[count * 4 + 1] = lantern.y + m.scroll * 0.9 * depth;
    agentData[count * 4 + 2] = agent.state === 'needs' ? 2 : 1;
    agentData[count * 4 + 3] = agent.state === 'running' ? 0.11 : 0.095;
    agentCol[count * 3] = lantern.col[0];
    agentCol[count * 3 + 1] = lantern.col[1];
    agentCol[count * 3 + 2] = lantern.col[2];
    count += 1;
  });

  // The light's main colour is the states' colours weighted by their shares.
  const c1 = [0, 1, 2].map((c) => {
    let avg = 0;
    for (let i = 0; i < 4; i++) avg += m.share[i] * STATE_COLS[i][c];
    return EMPTY_RGB[c] + (avg - EMPTY_RGB[c]) * m.present;
  });

  const tapped = tap !== undefined && tap.at > 0;
  const tapAge = tapped ? Math.min(99, Math.max(0, (Date.now() - tap.at) / 1000)) : 99;
  return {
    t: m.time,
    te: m.te,
    scroll: m.scroll,
    pan,
    energy: m.energy,
    alert: m.alert,
    k,
    res: [w * DPR, h * DPR],
    c1,
    c3: c1.map((v) => v * 0.45),
    touch: [m.touchX, m.touchY, m.strength],
    // The shaders' uv has y up, while the tap is stored from the top.
    tap: tapped ? [tap.x, 1 - tap.y, tapAge, 1] : [0.5, 0.5, 99, 0],
    agents: agentData,
    agentCol,
    nAgents: count,
    share: [...m.share],
    present: m.present,
    ...phasesAt(m.time, m.te),
  };
}

export const BackgroundCanvas = memo(function BackgroundCanvas({
  id,
  width,
  height,
  scroll,
  pan,
  touch,
  density = 1.5,
  active = true,
}: Props) {
  const inbox = useInbox();
  const { counts, agents } = useMemo(() => countStates(inbox), [inbox]);
  const countList = STATE_ORDER.map((key) => counts[key]);

  const effect = shaderEffect(id, Skia);
  const shrink = Math.max(1, (PixelRatio.get() || 1) / density);
  // fragCoord on the shrunk canvas, in the mock's pixels.
  const k = shrink * DPR;

  const target = useSharedValue<Target>({ counts: countList, agents });
  const size = useSharedValue({ width, height, k });
  // Time and the eased values live here. Reanimated registers the frame callback again
  // whenever this component re-renders, which resets timeSinceFirstFrame.
  const [first] = useState(() => firstMotion(countList));
  const motion = useSharedValue<Motion>(first);
  const [firstUniforms] = useState(() => uniformsFor(first, [], width, height, k, 0, undefined));
  const uniforms = useSharedValue<ShaderUniforms>(firstUniforms);

  useEffect(() => {
    target.value = { counts: STATE_ORDER.map((key) => counts[key]), agents };
  }, [target, counts, agents]);

  useEffect(() => {
    size.value = { width, height, k };
  }, [size, width, height, k]);

  const frames = useFrameCallback((frameInfo) => {
    'worklet';
    const dt = Math.min(0.05, (frameInfo.timeSincePreviousFrame ?? 0) / 1000);
    const goal = target.value;
    const want = wanted(goal.counts);
    const finger = touch?.finger.value;
    const tap = touch?.tap.value;
    const scrollWant = scroll ? Math.min(1, Math.max(0, scroll.value)) : 0;
    const { width: w, height: h, k: kNow } = size.value;

    motion.modify((m) => {
      'worklet';
      m.time += dt;
      const ease = 1 - Math.exp(-dt * 2);
      for (let i = 0; i < 4; i++) m.share[i] += (want.share[i] - m.share[i]) * ease;
      m.present += (want.present - m.present) * ease;
      m.energy += (want.energy - m.energy) * ease;
      m.alert += (want.alert - m.alert) * ease;
      // Energy added up over time. The shaders take speed from this, never from time times
      // speed, which makes the pattern jump when the speed changes.
      m.te += m.energy * dt;
      m.scroll += (scrollWant - m.scroll) * (1 - Math.exp(-dt * 6));
      const down = finger ? finger.down : false;
      if (finger && down) {
        m.touchX = finger.x;
        m.touchY = 1 - finger.y;
      }
      m.strength += ((down ? 1 : 0) - m.strength) * (1 - Math.exp(-dt * (down ? 5 : 2.5)));

      // One lantern per agent, each on its own path, so a count change doesn't move the rest.
      const next: Record<string, Lantern> = {};
      const follow = 1 - Math.exp(-dt * 1.6);
      const tint = 1 - Math.exp(-dt * 3);
      goal.agents.forEach((agent) => {
        let lantern = m.lanterns[agent.key];
        if (!lantern) {
          const seed = seedOf(agent.key);
          lantern = {
            seed,
            x: 0.3 + fract(seed * 0.6180339) * 0.4,
            y: 0.6 + fract(seed * 0.4142136) * 0.3,
            col: [...STATE_COLS[STATE_ORDER.indexOf(agent.state)]],
          };
        }
        const s = lantern.seed;
        const T = m.time;
        let tx = 0.5 + 0.38 * Math.sin(T * 0.07 + s) * Math.cos(T * 0.05 + s * 1.7);
        let ty = 0.74 + 0.16 * Math.sin(T * 0.06 + s * 2.3);
        if (m.strength > 0.05) {
          tx += (m.touchX - tx) * 0.75 * m.strength;
          ty += (m.touchY - ty) * 0.75 * m.strength;
        }
        lantern.x += (tx - lantern.x) * follow;
        lantern.y += (ty - lantern.y) * follow;
        const col = STATE_COLS[STATE_ORDER.indexOf(agent.state)];
        for (let c = 0; c < 3; c++) lantern.col[c] += (col[c] - lantern.col[c]) * tint;
        next[agent.key] = lantern;
      });
      m.lanterns = next;
      return m;
    });

    uniforms.value = uniformsFor(motion.value, goal.agents, w, h, kNow, pan ? pan.value : 0, tap);
  }, active);

  useEffect(() => {
    frames.setActive(active);
  }, [frames, active]);

  return (
    <View style={{ width, height, overflow: 'hidden' }} pointerEvents="none">
      <Canvas
        style={[
          styles.canvas,
          { width: width / shrink, height: height / shrink, transform: [{ scale: shrink }] },
        ]}
        colorSpace="srgb"
      >
        {effect ? (
          <Fill>
            <Shader source={effect} uniforms={uniforms} />
          </Fill>
        ) : null}
      </Canvas>
    </View>
  );
});

const styles = StyleSheet.create({
  canvas: {
    position: 'absolute',
    top: 0,
    left: 0,
    transformOrigin: 'top left',
  },
});
