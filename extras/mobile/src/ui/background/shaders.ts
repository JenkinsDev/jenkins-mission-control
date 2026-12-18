// The five backgrounds in SkSL, ported from the mock's GLSL
// (features/phone-backgrounds/design/settings-r1.html, COMMON and FRAGS).
//
// Skia's fragCoord has y down while WebGL's gl_FragCoord has y up, so every shader flips y
// first. fragCoord is on the shrunk canvas, so it is scaled by k into the mock's pixels,
// which res is given in. Kept free of the Skia runtime so node tests can compile the sources.
import type { SkRuntimeEffect } from '@shopify/react-native-skia';

import type { BackgroundId } from '../../app/background-store.ts';
import { rd } from '../tokens.ts';

const hex = (value: string): [number, number, number] => [
  parseInt(value.slice(1, 3), 16) / 255,
  parseInt(value.slice(3, 5), 16) / 255,
  parseInt(value.slice(5, 7), 16) / 255,
];

/** The four states' colours as 0 to 1 RGB, from Home's tokens. */
export const STATE_RGB = {
  needs: hex(rd.needs),
  stalled: hex(rd.stalled),
  read: hex(rd.read),
  running: hex(rd.running),
} as const;

/** The grey the light turns with no agents, from the mock. */
export const EMPTY_RGB: [number, number, number] = [0.3, 0.32, 0.42];

/** The radius of the circles that slow drifts run round, in noise units. */
export const PHASE_RADIUS = 40;

const TURN = Math.PI * 2;

function wrap(a: number): number {
  'worklet';
  return a - TURN * Math.floor(a / TURN);
}

// The mock's caustic step multipliers, 1 - 3.5 / (j + 1) for j from 0 to 3.
const CAUSTIC_STEPS = [1, 2, 3, 4].map((j) => 1 - 3.5 / j);

export interface Phases {
  beat: number[];
  curl: number[];
  waveA: number[];
  waveB: number[];
  slow: number[];
  swirl: number[];
}

/**
 * The time-driven phases the shaders take, from total time t and energy added up over time
 * te, both in seconds. They are worked out in double precision and wrapped to one turn, so
 * the GPU only sees small numbers. Each follows the mock's own speed with no jump at any time.
 */
export function phasesAt(t: number, te: number): Phases {
  'worklet';
  // Curtains: the mock's ph ran along one axis of the noise. Here it runs round a circle.
  const ph = 0.035 * (t + 1.5 * te);
  // Shallows: the mock's caustic time, without its mod 628.3, which jumped when it wrapped.
  const tt = 0.18 * t + 0.25 * te + 23;
  // The mock moved these fields diagonally by s in both x and y, a speed of s times root 2.
  const diag = Math.SQRT2 / PHASE_RADIUS;
  return {
    beat: [Math.sin(wrap(t * 2.2)), Math.sin(wrap(t * 2.4))],
    curl: [
      wrap(ph / PHASE_RADIUS),
      wrap((ph * 1.3) / PHASE_RADIUS),
      wrap((ph * 0.4) / PHASE_RADIUS),
    ],
    waveA: CAUSTIC_STEPS.map((m) => wrap(tt * m)),
    waveB: CAUSTIC_STEPS.map((m) => wrap(tt * 1.15 * m)),
    slow: [
      wrap((t * 0.05) / PHASE_RADIUS),
      wrap(t * 0.01 * diag),
      wrap(t * 0.03 * diag),
      wrap(t * 0.02 * diag),
    ],
    // Wake's and Ink's drift angles, round circles of radius 40 and 30 as in the mock.
    swirl: [wrap((0.05 * t + 0.1 * te) / 40), wrap((0.02 * t + 0.05 * te) / 30)],
  };
}

const f3 = (rgb: readonly number[]) => `float3(${rgb.map((v) => v.toFixed(4)).join(', ')})`;

const COMMON = `uniform float t;
uniform float te;
uniform float scroll;
uniform float pan;
uniform float energy;
uniform float alert;
uniform float k;
uniform float2 res;
uniform float3 c1;
uniform float3 c3;
uniform float3 touch;
uniform float4 tap;
uniform float4 agents[8];
uniform float3 agentCol[8];
uniform float nAgents;
uniform float4 share;
uniform float present;
// Phases worked out on the CPU in double precision by phasesAt(), each one wrapped so that
// nothing the GPU adds up grows without bound however long the app is open.
uniform float2 beat;
uniform float3 curl;
uniform float4 waveA;
uniform float4 waveB;
uniform float4 slow;
uniform float2 swirl;

const float3 NEED = ${f3(STATE_RGB.needs)};
const float3 STALL = ${f3(STATE_RGB.stalled)};
const float3 READ = ${f3(STATE_RGB.read)};
const float3 RUN = ${f3(STATE_RGB.running)};
const float3 EMPTY = ${f3(EMPTY_RGB)};
const float3 BG = float3(0.043, 0.047, 0.078);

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

// A noise value of about 0.3 to 0.7 spread over 0 to 1, close enough to even that each
// state's share of the screen matches its share of the agents.
float even(float v) {
  return smoothstep(0.3, 0.7, v);
}

// The colour of a spot whose evened noise is u, in Home's order of sections.
float3 stateCol(float u) {
  const float e = 0.07;
  u = e + clamp(u, 0.0, 1.0) * (1.0 - 2.0 * e);
  float a = share.x;
  float b = a + share.y;
  float c = b + share.z;
  float3 col = mix(NEED, STALL, smoothstep(a - e, a + e, u));
  col = mix(col, READ, smoothstep(b - e, b + e, u));
  col = mix(col, RUN, smoothstep(c - e, c + e, u));
  return mix(EMPTY, col, present);
}

// The mock's pixel coordinates with y up, from Skia's fragCoord on the shrunk canvas.
float2 toUv(float2 fragCoord) {
  return float2(fragCoord.x * k, res.y - fragCoord.y * k) / res;
}

// The radius of the circles that time runs round. Far from zero, phone GPUs lose precision
// in the hash and the light breaks into blocks, so noise coordinates stay near this size.
const float R = ${PHASE_RADIUS.toFixed(1)};

// A point on a circle of radius R, for a field that drifts. The drift keeps the same speed
// and turns slowly, which looks the same in noise that has no direction of its own.
float2 circle(float a) {
  return float2(cos(a), sin(a)) * R;
}

// A noise coordinate that runs along s in space and round the angle a in time. Near any
// angle it is the plain pair (s, time) turned and shifted, so it looks the same, but it
// stays within R + s of zero.
float2 polar(float s, float a) {
  return (R + s) * float2(cos(a), sin(a));
}

float2 asp(float2 uv) {
  return uv * float2(res.x / res.y, 1.0);
}

// The fade into the page colour at the bottom, and a still grain against banding. The grain
// is on the canvas's own pixels: on scaled coordinates the hash lines up into a dot pattern.
half4 finish(float3 col, float2 uv, float2 fragCoord) {
  col = mix(col * 0.8, BG, smoothstep(0.12 - scroll * 0.1, 0.62, 1.0 - uv.y));
  col += (h(fragCoord) - 0.5) * 0.015;
  return half4(half3(col), 1.0);
}

// A ring spreading out from the last tap. The mock's pow(x, 2.0) is written as x * x
// because pow of a negative number is undefined on some GPUs.
float ringAt(float2 p, float2 c, float speed, float width) {
  float r = length(p - c);
  float x = (r - tap.z * speed) * width;
  return exp(-x * x) * exp(-tap.z * 1.6) * tap.w;
}
`;

const WAKE = `half4 main(float2 fragCoord) {
  float2 uv = toUv(fragCoord);
  float2 off = float2(scroll * 0.3 + pan, -scroll * 1.4);
  float2 p = asp(uv) * 2.2 + off;
  float2 tp = asp(touch.xy) * 2.2 + off;
  float2 d = p - tp;
  float fall = exp(-dot(d, d) * 2.5) * touch.z;
  p += float2(-d.y, d.x) * fall * 0.9 - d * fall * 0.25;
  float2 cp = asp(tap.xy) * 2.2 + off;
  float ring = ringAt(p, cp, 1.3, 5.0);
  p += normalize(p - cp + 1e-4) * ring * 0.12;
  // The drift runs round a large circle so the noise's coordinates stay small however long
  // the app is open. Far from zero, phone GPUs lose precision in the hash.
  float2 drift = float2(cos(swirl.x), sin(swirl.x)) * 40.0;
  float2 q = float2(fbm(p + drift), fbm(p + float2(5.2, 1.3) - drift));
  float f = fbm(p + 1.7 * q + drift * 0.5);
  float3 sc = stateCol(even(fbm(p * 0.45 + q * 0.6 + drift * 0.3 + 11.0)));
  float3 col = mix(c3, sc, smoothstep(0.2, 0.8, f));
  col *= (0.55 + 0.6 * f) * (1.0 - 0.55 * scroll);
  col += ring * 0.35 * mix(sc, float3(1.0), 0.3);
  col += fall * 0.12 * sc;
  col += alert * NEED * 0.14 * (0.5 + 0.5 * beat.x) * smoothstep(0.35, 1.0, uv.y);
  return finish(col, uv, fragCoord);
}`;

const CURTAINS = `half4 main(float2 fragCoord) {
  float2 uv = toUv(fragCoord);
  float ax = res.x / res.y;
  float3 col = c3 * (0.25 + 0.25 * uv.y);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float depth = 1.0 - fi * 0.22;
    float2 q = float2(uv.x * ax + pan * (0.6 + depth * 1.4) + scroll * 0.2, uv.y - scroll * (0.25 + 0.5 * depth));
    float tq = touch.x * ax + pan * (0.6 + depth * 1.4) + scroll * 0.2;
    float w = fbm(polar(q.x * 1.1, curl.x) + float2(fi * 3.1, fi * 1.7));
    float bx = (q.x - tq) * 3.0;
    float bend = touch.z * (q.x - tq) * exp(-bx * bx) * 6.0 * depth;
    float x = q.x * (2.2 + fi * 0.7) + w * 3.2 + bend;
    float cp = 0.5 + 0.5 * cos(x * 3.14159);
    float crest = pow(cp, 10.0);
    float hem = 0.5 - fi * 0.04 + 0.22 * fbm(polar(q.x * 1.6, curl.y) + float2(fi * 5.0, 0.0));
    float v = smoothstep(hem, hem + 0.4, q.y) * smoothstep(1.45, 0.9, q.y);
    float streak = 0.75 + 0.25 * n(float2(q.x * 40.0, q.y * 2.0 + fi));
    float3 lc = stateCol(even(fbm(polar(q.x * 0.55, curl.z) + float2(fi * 2.3, fi))));
    col += lc * (0.18 * cp + 0.85 * crest) * v * streak * depth * 0.5;
  }
  float2 tc = asp(tap.xy);
  float ring = ringAt(asp(uv), tc, 0.9, 9.0);
  col += ring * 0.3 * c1;
  col += alert * NEED * 0.1 * (0.5 + 0.5 * beat.x) * smoothstep(0.5, 1.0, uv.y);
  col *= 1.0 - 0.45 * scroll;
  return finish(col, uv, fragCoord);
}`;

const INK = `half4 main(float2 fragCoord) {
  float2 uv = toUv(fragCoord);
  float2 off = float2(pan + scroll * 0.2, -scroll * 1.2);
  float2 p = asp(uv) * 1.7 + off;
  float2 tp = asp(touch.xy) * 1.7 + off;
  float2 d = p - tp;
  float fall = exp(-dot(d, d) * 3.0) * touch.z;
  p += float2(-d.y, d.x) * fall * 1.1;
  float2 flow = float2(cos(swirl.y), sin(swirl.y)) * 30.0;
  float2 w1 = float2(fbm(p * 1.2 + flow), fbm(p * 1.2 + float2(3.1, 7.7) + flow));
  float2 w2 = float2(
    fbm(p * 1.8 + 2.2 * w1 + float2(1.7, 9.2) - flow * 0.6),
    fbm(p * 1.8 + 2.2 * w1 + float2(8.3, 2.8))
  );
  float dens = fbm(p + 3.0 * w2 + flow * 0.5);
  float fil = exp(-abs(dens - 0.52) * 38.0);
  float3 sc = stateCol(even(w2.x));
  float3 col = mix(c3 * 0.35, sc * 0.95, smoothstep(0.38, 0.78, dens));
  col += fil * 0.16 * mix(sc, float3(1.0), 0.35);
  float2 cp = asp(tap.xy) * 1.7 + off;
  float r = length(p - cp);
  float rad = 0.08 + sqrt(tap.z) * 0.45;
  float drop = smoothstep(rad, rad * 0.45, r + (dens - 0.5) * 0.35) * exp(-tap.z * 0.35) * tap.w;
  col = mix(col, sc * 1.15, drop * 0.55);
  col *= 1.0 - 0.5 * scroll;
  col += alert * NEED * 0.08 * (0.5 + 0.5 * beat.x) * smoothstep(0.4, 1.0, uv.y);
  return finish(col, uv, fragCoord);
}`;

// The mock's phase for step j was tt * (1 - 3.5 / (j + 1)). It is only ever used inside
// sin and cos, so it arrives here already wrapped to one turn.
const SHALLOWS = `float caustic(float2 uv, float4 phase) {
  float2 p = mod(uv * 6.28318, 6.28318) - 250.0;
  float2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int j = 0; j < 4; j++) {
    float s = phase[j];
    i = p + float2(cos(s - i.x) + sin(s + i.y), sin(s - i.y) + cos(s + i.x));
    c += 1.0 / length(float2(p.x / (sin(i.x + s) / inten), p.y / (cos(i.y + s) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}

half4 main(float2 fragCoord) {
  float2 uv = toUv(fragCoord);
  float2 a = asp(uv);
  float2 ta = asp(touch.xy);
  float2 d = a - ta;
  float fall = exp(-dot(d, d) * 22.0) * touch.z;
  a = ta + d * (1.0 - 0.45 * fall);
  float2 ca = asp(tap.xy);
  float ring = ringAt(a, ca, 0.55, 14.0);
  a += normalize(a - ca + 1e-4) * ring * 0.03;
  float depth = scroll;
  float2 cu = a * (0.55 + 0.35 * depth) + float2(pan * 0.5, -scroll * 0.6);
  float c = caustic(cu, waveA);
  float c2v = caustic(cu * 1.9 + 3.7, waveB);
  float light = mix(c * 0.8 + c2v * 0.25, (c + c2v) * 0.35, depth);
  float rays = fbm(polar(a.x * 5.0 + a.y * 1.4 + pan * 2.0 - 2.0, slow.x)) * smoothstep(0.2, 1.0, uv.y);
  float3 sc = stateCol(even(fbm(a * 0.9 + float2(pan, -scroll) + circle(slow.y))));
  float3 base = mix(c3 * 0.5, sc * 0.55, smoothstep(0.1, 1.0, uv.y));
  float3 col = base * (0.7 + 0.5 * rays);
  col += mix(sc, float3(0.85, 0.95, 1.0), 0.45) * light * (0.5 - 0.3 * depth) * (0.6 + 0.6 * uv.y);
  col += fall * 0.15 * sc + ring * 0.25 * sc;
  col += alert * NEED * 0.1 * (0.5 + 0.5 * beat.x) * smoothstep(0.4, 1.0, uv.y);
  col *= 1.0 - 0.5 * depth;
  return finish(col, uv, fragCoord);
}`;

const LANTERNS = `half4 main(float2 fragCoord) {
  float2 uv = toUv(fragCoord);
  float2 P = asp(uv);
  float field = 0.0;
  float3 acc = float3(0.0);
  for (int i = 0; i < 8; i++) {
    if (float(i) >= nAgents) break;
    float4 ag = agents[i];
    float2 d = P - ag.xy;
    float r = ag.w;
    float f = r * r / (dot(d, d) + 0.004);
    // An agent that needs you pulses.
    if (ag.z > 1.5) f *= 1.0 + 0.55 * (0.5 + 0.5 * beat.y);
    field += f;
    acc += agentCol[i] * f;
  }
  float3 lc = acc / max(field, 1e-3);
  float glow = 1.0 - exp(-field * 0.5);
  float body = smoothstep(0.9, 3.0, field);
  float haze = 0.8 + 0.4 * fbm(P * 2.2 + float2(pan * 0.5, -scroll) + circle(slow.z));
  float3 sc = stateCol(even(fbm(P * 0.8 + float2(pan * 0.5, -scroll) + circle(slow.w) + 7.0)));
  float3 col = mix(c3, sc * 0.5, 0.35) * (0.18 + 0.2 * uv.y);
  col += lc * (glow * 0.45 + body * 0.3) * haze;
  float2 ca = asp(tap.xy);
  col += ringAt(P, ca, 0.7, 12.0) * 0.3 * lc;
  col *= 1.0 - 0.45 * scroll;
  return finish(col, uv, fragCoord);
}`;

/** The full SkSL source of each background. Every one takes the same uniforms. */
export const SHADER_SOURCES: Record<BackgroundId, string> = {
  wake: COMMON + WAKE,
  curtains: COMMON + CURTAINS,
  ink: COMMON + INK,
  shallows: COMMON + SHALLOWS,
  lanterns: COMMON + LANTERNS,
};

interface EffectMaker {
  RuntimeEffect: { Make(source: string): SkRuntimeEffect | null };
}

const effects = new Map<BackgroundId, SkRuntimeEffect | null>();

/** The compiled effect for a background, made the first time it is asked for. */
export function shaderEffect(id: BackgroundId, skia: EffectMaker): SkRuntimeEffect | null {
  if (!effects.has(id)) effects.set(id, skia.RuntimeEffect.Make(SHADER_SOURCES[id]));
  return effects.get(id) ?? null;
}
