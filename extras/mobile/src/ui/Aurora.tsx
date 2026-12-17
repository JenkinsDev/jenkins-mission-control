import { memo, useEffect, useMemo } from 'react';
import { PixelRatio, StyleSheet, useWindowDimensions, View } from 'react-native';
import {
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useShell } from '../app/shell';

// The mock caps the background's pixel density at 2: its shader works in those pixels.
const DPR = Math.min(2, PixelRatio.get() || 1);
// The aurora is soft, so it is drawn at 1.5 pixels per dp on a canvas shrunk by SHRINK and
// scaled back up. At the phone's full density the shader can't keep up with every frame.
const SHRINK = Math.max(1, (PixelRatio.get() || 1) / 1.5);
// fragCoord on the shrunk canvas, in the mock's pixels.
const K = SHRINK * DPR;
// How far the aurora drifts per page while you swipe between pages, in shader units
// (the screen is about 1.1 wide). It follows the finger, slower than the pages.
const PAN_PER_PAGE = 0.18;

const hex = (value: string): readonly number[] =>
  [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);

// Round 29 starts Aurora in the needs state with #6f95ec and resets pulseT,
// so the pulse is at 0 and the colours ease nowhere.
const C1 = hex('#6f95ec');
const C2 = hex('#a8465e');
const C3 = C1.map((v) => v * 0.45);
const ENERGY = 1;
const PULSE = 0;

// The mock's FRAG shader, in SkSL. Skia's fragCoord has y down, while WebGL's
// gl_FragCoord has y up, so y is flipped before any of the maths. DPR is baked
// in so res and grain use the mock's physical-pixel coordinates.
const FRAG = `uniform float t;
uniform float2 res;
uniform float3 c1;
uniform float3 c2;
uniform float3 c3;
uniform float energy;
uniform float pulse;
uniform float scroll;
uniform float k;
uniform float pan;

// A hash without sin(): sin of large values differs between GPUs and breaks into
// streaks on phone GPUs. The mock uses the same hash, so both draw the same noise.
float h(float2 p) {
  float3 p3 = fract(float3(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float n(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  // Quintic blend: smooth through the grid lines, where the cubic one left creases.
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(h(i), h(i + float2(1.0, 0.0)), f.x),
    mix(h(i + float2(0.0, 1.0)), h(i + float2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(float2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * n(p);
    // Each octave turned about 37 degrees, so the grids of the octaves don't line up.
    p = float2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y) * 2.02;
    a *= 0.5;
  }
  return v;
}

// A still, fine dither against banding in the dark gradients. It doesn't change per frame:
// re-rolled every frame and scaled up from the smaller canvas, it read as crawling specks.
float3 grain(float3 c, float2 fc) {
  return c + (h(fc) - 0.5) * 0.015;
}

half4 main(float2 fragCoord) {
  float2 fc = float2(fragCoord.x * k, res.y - fragCoord.y * k);
  float2 uv = fc / res;
  float2 p = uv * float2(res.x / res.y, 1.0) * 2.2;
  p.y -= scroll * 1.4;
  p.x += scroll * 0.3;
  p.x += pan;
  float sp = 0.05 + 0.1 * energy;
  // The drift runs at the same speed round a large circle instead of a straight line, so
  // the noise's coordinates stay small however long the app is open. Far from zero, phone
  // GPUs lose precision in the hash and the aurora breaks into blocks.
  float2 drift = float2(cos(t * sp / 40.0), sin(t * sp / 40.0)) * 40.0;
  float2 q = float2(fbm(p + drift), fbm(p + float2(5.2, 1.3) - drift));
  float f = fbm(p + 1.7 * q + drift * 0.5);
  float3 col = mix(c3, c1, smoothstep(0.2, 0.8, f));
  col = mix(col, c2, smoothstep(0.5, 1.0, q.y) * 0.7);
  col *= (0.55 + 0.6 * f) * (1.0 - 0.55 * scroll);
  col += pulse * 0.3 * c1 * exp(-abs(uv.y - pulse) * 10.0);
  col = mix(
    col * 0.8,
    float3(0.043, 0.047, 0.078),
    smoothstep(0.12 - scroll * 0.1, 0.62, 1.0 - uv.y)
  );
  // On the canvas's own pixels: on scaled coordinates the hash lines up into a dot pattern.
  float3 rgb = grain(col, fragCoord);
  return half4(rgb.x, rgb.y, rgb.z, 1.0);
}`;

type ShaderUniforms = {
  [name: string]: number | readonly number[];
};

function uniformsAt(
  t: number,
  width: number,
  height: number,
  scroll: number,
): ShaderUniforms {
  return {
    t,
    res: [width * DPR, height * DPR],
    c1: C1,
    c2: C2,
    c3: C3,
    energy: ENERGY,
    pulse: PULSE,
    scroll,
    k: K,
    pan: 0,
  };
}

// The top fade (the mock's .pscrim) is drawn by Home, under its orb card.

function Botfade() {
  return (
    <View style={styles.botfade} pointerEvents="none">
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id="aurora-botfade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0b0c14" stopOpacity={0} />
            <Stop offset="0.6" stopColor="#0b0c14" stopOpacity={1} />
            <Stop offset="1" stopColor="#0b0c14" stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#aurora-botfade)" />
      </Svg>
    </View>
  );
}

export const Aurora = memo(function Aurora() {
  const { homeScrollY, page } = useShell();
  const { width, height } = useWindowDimensions();
  const effect = useMemo(() => Skia.RuntimeEffect.Make(FRAG), []);
  const canvasSize = useSharedValue({ width, height });
  const scroll = useSharedValue(0);
  // Time adds up frame by frame. Reanimated registers the frame callback again whenever this
  // component re-renders (a page change does that), which resets timeSinceFirstFrame.
  const time = useSharedValue(0);
  const uniforms = useSharedValue<ShaderUniforms>(
    uniformsAt(0, width, height, 0),
  );

  useEffect(() => {
    canvasSize.value = { width, height };
  }, [canvasSize, width, height]);

  useFrameCallback((frameInfo) => {
    'worklet';
    const previous = frameInfo.timeSincePreviousFrame ?? 0;
    const dt = Math.min(0.05, previous / 1000);
    const want = Math.min(1, Math.max(0, homeScrollY.value / 400));
    scroll.value += (want - scroll.value) * (1 - Math.exp(-dt * 6));
    time.value += dt;
    const size = canvasSize.value;
    uniforms.value = {
      t: time.value,
      res: [size.width * DPR, size.height * DPR],
      c1: C1,
      c2: C2,
      c3: C3,
      energy: ENERGY,
      pulse: PULSE,
      scroll: scroll.value,
      k: K,
      pan: page.value * PAN_PER_PAGE,
    };
  }, true);

  return (
    <>
      <Canvas
        style={[styles.canvas, { width: width / SHRINK, height: height / SHRINK }]}
        pointerEvents="none"
        colorSpace="srgb"
      >
        {effect ? (
          <Fill>
            <Shader source={effect} uniforms={uniforms} />
          </Fill>
        ) : null}
      </Canvas>
      <Botfade />
    </>
  );
});

const styles = StyleSheet.create({
  canvas: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 0,
    transformOrigin: 'top left',
    transform: [{ scale: SHRINK }],
  },
  botfade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 110,
    zIndex: 5,
  },
});
