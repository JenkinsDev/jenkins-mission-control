---
name: theory-testing
description: Check an assumption with a small throwaway script before relying on it. Use when working out maths or formulas, running analyses, or when unsure how a library, API, tool or data source actually behaves.
---

# Theory testing

Before building on an assumption I'm not sure of, prove it with a small
script outside the repo.

- Write the script in a temp location that suits the system (the session
  scratchpad, or `$TMPDIR/<project>-theory/`), never in the repo.
- Make it answer one question with real output: a formula's result, how a
  library handles an edge case, what shape some data really has.
- Read-only toward the world: no writes to real data, shared databases or
  outside services (see the safety rule).
- Report what the script showed, including when it proved me wrong.
- This doesn't replace tests in the repo. Once the assumption holds, the
  behaviour that matters gets a real test there.
