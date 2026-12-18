---
name: plan-and-grill
description: Plan a change, then grill it with the user until it stops changing, before any code is written. Use before large rewrites, significant features, changes to critical or hard-to-reverse systems, or when the user says "plan and grill", "grill this" or "stress-test the plan".
---

# Plan and grill

Theory only: no code gets written here. Surface disagreements and unknowns
now, while they're cheap.

## 1. Draft a precise plan
Read the real files first. Then write the plan as a short list of exact
edits, not a design essay:
- the file and where in it (function, line, neighbouring symbol),
- the current text and the new text, or a code sketch for new code,
- the order of the edits, with the riskiest step marked,
- the docs that change with it (`docs/` pages),
- what is out of scope.
Cut nice-to-haves: extra safety nets, broad test matrices, generalisations
nobody asked for.

## 2. List the assumptions
About the code, the data, the user's intent and the runtime. Mark the ones
I'm least sure of.

## 3. Grill it
Attack my own draft. For each major decision:
- What breaks if this assumption is wrong?
- What's the simpler alternative, and why did I reject it?
- How does it fail, and how would we notice?
- What does it make harder later?
- Which step is least reversible?
Assume the plan is wrong until it survives. Don't soften the critique to
be agreeable.

## 4. Go back and forth
Put the weak points to the user as concrete questions, one real fork at a
time. In Herdr, post each one as a decision callout and end the turn (see
the callouts rule); elsewhere use a question tool if the agent has one.
Update the plan, re-grill if the change was material. Stop when grilling no
longer changes what would be built; endless grilling is procrastination.

## 5. Record it and stop
Restate the agreed plan with its decisions and rejected alternatives.
For non-trivial work, write it to a feature folder with the
feature-development-flow skill. Then stop: implementing is a separate
decision the user makes.
