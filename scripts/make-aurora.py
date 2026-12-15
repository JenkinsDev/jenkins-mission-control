#!/usr/bin/env python3
"""Draws the aurora layers the Kanban view fades and drifts over its night sky.

Writes extras/herdr-app/mods/hd-kanban/sky/aurora-{1,2,3}.png. Needs ImageMagick
(`magick`) to encode the PNGs. The layers are small on purpose: Herdr scales
them up, and an aurora is soft anyway.
"""
import math, os, random, subprocess, sys, tempfile

W, H = 644, 377  # the sky picture's shape, at a quarter of its size
OUT = os.path.join(os.path.dirname(__file__), "..", "extras", "herdr-app", "mods", "hd-kanban", "sky")

GREEN, TEAL, VIOLET = (72, 232, 160), (58, 198, 196), (136, 96, 236)

def noise(rng, cycles):
    """Smooth 1D noise in 0..1 with `cycles` bumps across the layer."""
    knots = [rng.random() for _ in range(cycles + 2)]
    def at(u):
        x = u * cycles
        i = int(x)
        f = x - i
        f = f * f * (3 - 2 * f)
        return knots[i] * (1 - f) + knots[i + 1] * f
    return at

def mix(a, b, k):
    return tuple(a[i] + (b[i] - a[i]) * k for i in range(3))

def layer(seed, base, tilt, waves, reach, strength):
    rng = random.Random(seed)
    rays, fine, drift, tint = noise(rng, 70), noise(rng, 220), noise(rng, 4), noise(rng, 6)
    phases = [rng.random() for _ in waves]
    out = bytearray(W * H * 4)
    for x in range(W):
        u = x / (W - 1)
        edge = base + tilt * (u - 0.5) + sum(a * math.sin(2 * math.pi * (f * u + p)) for (a, f), p in zip(waves, phases))
        ray = 0.5 + 0.5 * (0.7 * rays(u) + 0.3 * fine(u))
        body = drift(u) ** 1.6
        sides = min(1.0, u / 0.12, (1 - u) / 0.12)  # nothing at the layer's ends, so drifting shows no seam
        height = reach * (0.6 + 0.8 * ray)
        low = mix(GREEN, TEAL, tint(u))
        for y in range(H):
            d = edge - y / (H - 1)  # how far above the curtain's lower edge
            glow = math.exp(d / 0.012) if d < 0 else math.exp(-d / height)
            alpha = max(0.0, min(1.0, glow * ray * body * sides * strength))
            if alpha < 0.004:
                continue
            color = mix(low, VIOLET, min(1.0, max(0.0, d) / (height * 2.2)))
            i = (y * W + x) * 4
            out[i:i + 4] = bytes((int(color[0]), int(color[1]), int(color[2]), int(alpha * 255)))
    return out

LAYERS = [
    dict(seed=11, base=0.30, tilt=-0.24, waves=[(0.05, 0.9), (0.02, 2.7)], reach=0.15, strength=0.80),
    dict(seed=23, base=0.22, tilt=-0.16, waves=[(0.04, 1.3), (0.02, 3.1)], reach=0.18, strength=0.65),
    dict(seed=37, base=0.34, tilt=-0.20, waves=[(0.05, 0.7), (0.015, 4.2)], reach=0.11, strength=0.70),
]

for n, spec in enumerate(LAYERS, 1):
    with tempfile.NamedTemporaryFile(suffix=".rgba", delete=False) as raw:
        raw.write(layer(**spec))
    target = os.path.join(OUT, f"aurora-{n}.png")
    subprocess.run(["magick", "-size", f"{W}x{H}", "-depth", "8", f"rgba:{raw.name}",
                    "-channel", "RGBA", "-blur", "0x2.2", "-strip", target], check=True)
    os.unlink(raw.name)
    print(target)
