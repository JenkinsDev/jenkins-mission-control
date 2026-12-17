---
name: design-exploration
description: Explore a visual design with the user through rounds of 3-5 local HTML variants before building it into the project. Use for any visual or UI work, such as a card, screen, game UI, icon, SVG, animation or shader, and whenever the user asks for mocks, examples, options or concepts.
---

# Design exploration

Visual work starts as an exploration, not in the project.

## Rounds
1. Write a single local HTML file in a temp location that suits the system
   (e.g. `$TMPDIR/<project>-design/<topic>-r1.html`) and open it for the
   user (`open <file>` on macOS).
2. Put 3-5 numbered variants side by side. They can be anything the task
   needs: a card prototype, SVGs, WebGL with shaders. Make them interactive
   when interaction is part of the design.
3. Refine from the feedback:
   - "they all suck": take a different direction, fresh variants.
   - "I like 3": refine 3 into new variants.
   - "I like 3 & 5": merge those concepts and generate new variants.
   Each round is a new file (`-r2`, `-r3`, ...) so earlier rounds stay.
4. Only the chosen design moves into the project.

## Building the chosen design
- Use the project's own components, tokens and fonts. Take exact values
  from the chosen mock; don't guess.
- Motion is eased and quick. Light springs are fine on things you touch;
  nothing wobbles, and entrances don't replay.
- Nothing that looks machine-made: no purple gradients, gradient text,
  decorative glyphs or filler copy.
