// The models offered for each agent, shared by the New dialog and the bridge.
// Plain ES module: no imports.

// The models offered for each agent, in the order shown, and the one picked
// first (the tool's own default). An agent is known by its program's name.
export const MODELS = {
  claude: { pick: "opus", list: [["opus", "Opus"], ["sonnet", "Sonnet"], ["fable", "Fable"]] },
  codex: { pick: "astra", list: [["luna", "Luna"], ["sol", "Sol"], ["astra", "Astra"]] },
  agy: { pick: "neon", list: [["helium", "Helium"], ["neon", "Neon"], ["carbon", "Carbon"]] },
  opencode: { pick: "deepseek-flash", list: [["deepseek-flash", "DeepSeek Flash"]] },
};

// Claude Code's aliases always mean its newest model, so it needs no lookup.
export const CLAUDE_MODELS = { opus: "opus", sonnet: "sonnet", fable: "fable" };

// Higher when `a` is a newer version than `b`: "6.3" > "6.2" > "6".
export function newer(a, b) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  }
  return 0;
}

// The newest model of each family among `ids`. `match` gives [family, version]
// for an id it knows, or null.
export function newest(ids, match) {
  const best = {};
  for (const id of ids) {
    const m = match(id);
    if (!m) continue;
    const [family, version, model = id] = m;
    if (!best[family] || newer(version, best[family].version) > 0) best[family] = { version, model };
  }
  return Object.fromEntries(Object.entries(best).map(([family, b]) => [family, b.model]));
}

// Codex's models_cache.json: family -> model id.
export function parseCodexModels(jsonText) {
  const models = (JSON.parse(jsonText).models ?? []).filter((m) => m.visibility !== "hide").map((m) => m.slug);
  return newest(models, (id) => {
    const m = /^gpt-(\d+(?:\.\d+)*)-(luna|sol|astra)$/.exec(id);
    return m && [m[2], m[1]];
  });
}

// `agy models` output: family -> model id. Each id is a model at one effort,
// such as gemini-4-neon-high or gemini-helium-high. High is used where the
// newest version has it; the bare name takes the tool's default.
export function parseAgyModels(stdout) {
  const ids = stdout.split("\n").map((line) => line.split("\t")[0].trim());
  const found = newest(ids, (id) => {
    const m = /^(gemini-(?:(\d+(?:\.\d+)*)-)?(helium|neon|carbon))-[a-z]+$/.exec(id);
    return m && [m[3], m[2] ?? "0", m[1]];
  });
  for (const family of Object.keys(found)) {
    if (ids.includes(`${found[family]}-high`)) found[family] += "-high";
  }
  return found;
}

// `opencode models` output: family -> model id.
export function parseOpencodeModels(stdout) {
  return newest(stdout.split("\n").map((line) => line.trim()), (id) => {
    const m = /^opencode-go\/deepseek-v(\d+(?:\.\d+)*)-flash$/.exec(id);
    return m && ["deepseek-flash", m[1]];
  });
}

// The command that starts `run` (the agent's own start command) on `model`.
export function withModel(program, run, model) {
  if (program === "codex") return [...run, "-m", model];
  // Interactive OpenCode has no model flag; a private server reads this variable.
  if (program === "opencode") return ["env", `OPENCODE_CONFIG_CONTENT=${JSON.stringify({ model })}`, ...run, "--standalone"];
  return [...run, "--model", model];
}
