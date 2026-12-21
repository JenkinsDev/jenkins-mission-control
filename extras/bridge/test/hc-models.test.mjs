import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLAUDE_MODELS,
  parseCodexModels,
  parseAgyModels,
  parseOpencodeModels,
} from "../../herdr-app/mods/hd-new/models.js";

test("model parsers pick the newest version of each family", () => {
  const codex = JSON.stringify({
    models: [
      { slug: "gpt-5.9-luna" },
      { slug: "gpt-6.2-luna" },
      { slug: "gpt-6.10-sol" },
      { slug: "gpt-7.1-sol", visibility: "hide" },
    ],
  });
  assert.deepEqual(parseCodexModels(codex), {
    luna: "gpt-6.2-luna",
    sol: "gpt-6.10-sol",
  });

  const agy = [
    "gemini-4-neon-high\tNeon High",
    "gemini-4-neon-low\tNeon Low",
    "gemini-4.1-neon-high",
    "gemini-5-carbon-low",
    "gemini-helium-high\tGemini Helium (High)",
    "gemini-helium-low\tGemini Helium (Low)",
    "gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)",
  ].join("\n");
  assert.deepEqual(parseAgyModels(agy), {
    neon: "gemini-4.1-neon-high",
    carbon: "gemini-5-carbon",
    helium: "gemini-helium-high",
  });

  const agyVersionedHelium = [
    "gemini-helium-high\tGemini Helium (High)",
    "gemini-5-helium-low\tGemini 5 Helium (Low)",
  ].join("\n");
  assert.deepEqual(parseAgyModels(agyVersionedHelium), {
    helium: "gemini-5-helium",
  });

  const opencode = [
    "  opencode-go/deepseek-v5-flash ",
    "opencode-other/some-model",
    "opencode-go/deepseek-v6.2-flash",
    "opencode-go/deepseek-v6.10-flash",
  ].join("\n");
  assert.deepEqual(parseOpencodeModels(opencode), {
    "deepseek-flash": "opencode-go/deepseek-v6.10-flash",
  });

  assert.deepEqual(CLAUDE_MODELS, { opus: "opus", sonnet: "sonnet", fable: "fable" });
});
