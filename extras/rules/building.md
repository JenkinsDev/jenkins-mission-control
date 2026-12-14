# Building

- Surgical: make the smallest change that does what was asked. No extra
  features, generalisations or wrappers nobody asked for.
- Guards where they make sense (client input, optional values, trust
  boundaries), not speculative ones that restate a guarantee the code
  already has.
- Additive: new work doesn't change existing behaviour, shared components,
  or live integrations. If the new feature seems to need that, ask first.
- Match the codebase: find the sibling that already does something similar
  and follow its patterns, naming and structure. Neither over- nor
  under-abstract. Reuse existing helpers before writing new ones.
- Root cause first. No timers, retries, or one-symptom patches to make a
  problem go away. Three failed fixes means the approach is wrong: stop and
  rethink with the user.
- File size: around 300 lines is worth a mention, never a reason by itself
  to split a file that belongs together.
