---
name: scrutinize-implementation
description: Critically examine existing code to find bugs, gaps and the nagging "something isn't right", then grill the findings before reporting. Use when the user describes a problem with code that already exists, suspects a bug, or says "scrutinize this", "something feels off" or "grill the implementation".
---

# Scrutinize implementation

Like plan-and-grill, but aimed at real code. The code's behaviour is the
truth; my mental model is a guess.

## 1. Capture the doubt
Get the symptom as concretely as possible: what's wrong, when, and what was
expected. If it's vague, ask one sharp question. For UI symptoms, ask the
user for a screenshot or description; don't drive a browser.

## 2. Read the real code
Read the implementation and its callers, not what it "should" do. Trace the
data end to end. Find every call site of anything suspect.

## 3. Scrutinize against intent
- Which inputs were never considered? (empty, null, large, concurrent,
  malformed)
- Where does it assume something it never checks?
- How does it differ from a working example elsewhere in the codebase?
- Which error is swallowed, logged and ignored, or handled wrong?
- Does the output match the spec, or does it just run without erroring?
Use the project's CLAUDE.md, AGENTS.md and docs to see what was intended.

## 4. Grill the findings
Attack each one before reporting it. Can I reproduce it? Is it the root
cause or a symptom of something upstream? Would the fix break another
caller? Re-check every "confirmed" claim with my own search, including
claims from delegates and tools. Drop findings that don't survive.

## 5. Report, then fix
Report confirmed findings with `file:line` evidence and the root cause.
Fix what's inside the agreed scope; propose anything outside it first.
- Write a test that reproduces the bug and watch it fail. If it passes
  before the fix, the test is too weak: that is a finding, not a formality.
- Fix the root cause, watch the test pass, rerun the surrounding tests.
- Three failed fixes means the approach is wrong: stop and rethink with
  the user.
