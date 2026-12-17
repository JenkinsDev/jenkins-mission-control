// New dialog: start an agent in an existing space or in a new space.
// Opened as a dialog overlay by the title bar's New button.

import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea, ScrollHandle } from "gpui-base";
import { run, props, closeOverlay, theme, spaces, knownAgents, exec, shared, setShared, checking, window, home } from "herdr";

const SWATCHES = ["ansi4", "ansi6", "ansi2", "ansi3", "ansi1", "ansi5", "ansi7", "ansi8"];
const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };
const NAMING_LINE = 'Name this tab for the work with: herdr-app do tab.rename --id <your tab id> --name "<name>" (find your tab id with hc get $HC_TERMINAL_ID --json, labels herdr.tab).';

const base = (path) => {
  const p = (path ?? "").replace(/\/+$/, "");
  return p.split("/").pop() || p;
};
const normPath = (path) => (path ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const displayPath = (path, userHome) => {
  const p = normPath(path);
  const h = normPath(userHome);
  return h && (p === h || p.startsWith(`${h}/`)) ? `~${p.slice(h.length)}` : p;
};
const activeMachine = () => spaces().find((s) => s.active)?.machine ?? null;

// The models offered for each agent, in the order shown, and the one picked
// first (the tool's own default). An agent is known by its program's name.
const MODELS = {
  claude: { pick: "opus", list: [["opus", "Opus"], ["sonnet", "Sonnet"], ["fable", "Fable"]] },
  codex: { pick: "astra", list: [["luna", "Luna"], ["sol", "Sol"], ["astra", "Astra"]] },
  agy: { pick: "neon", list: [["hydrogen", "Hydrogen"], ["neon", "Neon"], ["carbon", "Carbon"]] },
  opencode: { pick: "deepseek-flash", list: [["deepseek-flash", "DeepSeek Flash"]] },
};
const programOf = (argv) => base(argv?.[0] ?? "");

// Higher when `a` is a newer version than `b`: "6.3" > "6.2" > "6".
function newer(a, b) {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  }
  return 0;
}

// The newest model of each family among `ids`. `match` gives [family, version]
// for an id it knows, or null.
function newest(ids, match) {
  const best = {};
  for (const id of ids) {
    const m = match(id);
    if (!m) continue;
    const [family, version, model = id] = m;
    if (!best[family] || newer(version, best[family].version) > 0) best[family] = { version, model };
  }
  return Object.fromEntries(Object.entries(best).map(([family, b]) => [family, b.model]));
}

// Each tool's newest model per family, read on that machine: family -> model id.
// Claude Code's aliases always mean its newest model, so it needs no lookup.
const FINDERS = {
  claude: async () => ({ opus: "opus", sonnet: "sonnet", fable: "fable" }),
  codex: async (machine) => {
    const r = await exec("sh", ["-lc", "cat ~/.codex/models_cache.json"], { on: machine, timeout: 15000 });
    const models = (JSON.parse(r.stdout).models ?? []).filter((m) => m.visibility !== "hide").map((m) => m.slug);
    return newest(models, (id) => {
      const m = /^gpt-(\d+(?:\.\d+)*)-(luna|sol|astra)$/.exec(id);
      return m && [m[2], m[1]];
    });
  },
  agy: async (machine) => {
    const r = await exec("sh", ["-lc", "agy models"], { on: machine, timeout: 30000 });
    const ids = r.stdout.split("\n").map((line) => line.split("\t")[0].trim());
    // Each id is a model at one effort, such as gemini-4-neon-high. High is
    // used where the newest version has it; the bare name takes the tool's default.
    const found = newest(ids, (id) => {
      const m = /^(gemini-(\d+(?:\.\d+)*)-(hydrogen|neon|carbon))-[a-z]+$/.exec(id);
      return m && [m[3], m[2], m[1]];
    });
    for (const family of Object.keys(found)) {
      if (ids.includes(`${found[family]}-high`)) found[family] += "-high";
    }
    return found;
  },
  opencode: async (machine) => {
    const r = await exec("sh", ["-lc", "opencode models"], { on: machine, timeout: 15000 });
    return newest(r.stdout.split("\n").map((line) => line.trim()), (id) => {
      const m = /^opencode-go\/deepseek-v(\d+(?:\.\d+)*)-flash$/.exec(id);
      return m && ["deepseek-flash", m[1]];
    });
  },
};

// The command that starts `run` (the agent's own start command) on `model`.
function withModel(program, run, model) {
  if (program === "codex") return [...run, "-m", model];
  // Interactive OpenCode has no model flag; a private server reads this variable.
  if (program === "opencode") return ["env", `OPENCODE_CONFIG_CONTENT=${JSON.stringify({ model })}`, ...run, "--standalone"];
  return [...run, "--model", model];
}

// Folders at most three levels under home and home/Code, on that machine.
async function findFolders(query, machine, homes) {
  const key = machine ?? "";
  let userHome = homes[key];
  if (!userHome) {
    let r = null;
    try { r = await exec("sh", ["-c", 'printf %s "$HOME"'], { on: machine }); } catch {}
    if (!r || r.code !== 0 || !r.stdout.trim()) {
      try { r = await exec("powershell.exe", ["-NoProfile", "-Command", "[Console]::Write($HOME)"], { on: machine }); } catch {}
    }
    if (!r || r.code !== 0 || !r.stdout.trim()) throw new Error("Could not find the home folder.");
    userHome = r.stdout.trim().replace(/\\/g, "/").replace(/\/+$/, "");
    homes[key] = userHome;
  }
  const script = 'find "$1" -maxdepth 3 -type d 2>/dev/null | head -n 12000; find "$1/Code" -maxdepth 3 -type d 2>/dev/null | head -n 12000';
  const r = await exec("sh", ["-c", script, "sh", userHome], { on: machine, timeout: 15000 });
  if (r.code !== 0 && !r.stdout.trim()) throw new Error(r.stderr || "find failed");
  const all = [...new Set(r.stdout.split("\n").filter(Boolean))];
  const q = query.toLowerCase();
  const isPath = q.startsWith("~") || q.startsWith("/");
  const target = q.startsWith("~") ? `${userHome.toLowerCase()}${q.slice(1)}` : q;
  const scored = [];
  for (const path of all) {
    const p = path.toLowerCase();
    const b = base(p);
    let score = 0;
    if (isPath) score = p.startsWith(target) ? 3 : 0;
    else if (b.startsWith(q)) score = 3;
    else if (b.includes(q)) score = 2;
    else if (p.includes(q)) score = 1;
    if (score) scored.push({ path, score });
  }
  scored.sort((a, b) => b.score - a.score || a.path.length - b.path.length || a.path.localeCompare(b.path));
  return { home: userHome, folders: scored.slice(0, 50).map((x) => x.path) };
}

const sameFolder = (a, b) => normPath(a) === normPath(b);

export default class NewDialog extends View {
  init(_props, cx) {
    const initial = props() ?? {};
    this.target = null; // null | {kind:"space", id, name, machine} | {kind:"folder", folder, machine, home}
    this.query = "";
    this.at = 0;
    this.error = "";
    this.started = false;
    this.machine = activeMachine();
    this.agentsCache = {}; // machine key -> { loading, agents, failed }
    this.models = {}; // "machine|program" -> { loading, found: {family: model id} }
    this.modelPick = {}; // program -> family
    this.homes = {};
    this.folders = [];
    this.foldersHome = "";
    this.foldersQuery = "";
    this.foldersMachine = null;
    this.folderLoading = false;
    this.foldersError = false;
    this.searchSeq = 0;
    this.searchTask = null;
    this.agentKey = null;
    this.color = SWATCHES[0];
    this.spaceName = null;
    this.spaceNameText = "";
    this.spaceNameFocused = false;
    this.whereScroll = ScrollHandle.new();
    this.handle = cx.focus_handle();

    this.where = InputState.new({ placeholder: "Search spaces, or type a folder to make a new one" });
    this.whereFocused = true;
    this.where.on("change", (_e, cx) => this.onQuery(cx));
    this.where.on("submit", (_e, cx) => {
      if (!this.target) this.pick(this.pickable()[this.at], cx);
    });
    this.where.on("focus", (_e, cx) => { this.whereFocused = true; cx.notify(); });
    this.where.on("blur", (_e, cx) => { this.whereFocused = false; cx.notify(); });

    this.brief = TextareaState.new({
      placeholder: "What should it do? The agent names its tab from this.",
      rows: 3,
      ...(typeof initial.brief === "string" ? { value: initial.brief } : {}),
    });
    this.briefFocused = false;
    this.brief.on("focus", (_e, cx) => { this.briefFocused = true; cx.notify(); });
    this.brief.on("blur", (_e, cx) => { this.briefFocused = false; cx.notify(); });

    this.tabName = InputState.new({ placeholder: "Optional" });
    this.tabNameFocused = false;
    this.tabName.on("focus", (_e, cx) => { this.tabNameFocused = true; cx.notify(); });
    this.tabName.on("blur", (_e, cx) => { this.tabNameFocused = false; cx.notify(); });

    this.where.focus();
    if (checking()) return;
    this.handle.focus();
    const folder = typeof initial.folder === "string" && initial.folder ? initial.folder : null;
    if (folder) {
      this.foldersHome = home();
      const open = spaces().find((s) => sameFolder(s.folder, folder));
      this.pick(open ? { kind: "space", space: open } : { kind: "folder", path: folder, machine: null }, cx);
    } else {
      cx.timer.after(100, () => this.where.focus());
      this.loadAgents(this.machine, cx);
    }
  }

  close() {
    closeOverlay(props()?.overlay);
  }

  cancelSearch() {
    this.searchSeq++;
    if (this.searchTask) {
      this.searchTask.cancel();
      this.searchTask = null;
    }
    this.folderLoading = false;
    this.foldersError = false;
  }

  loadAgents(machine, cx) {
    const key = machine ?? "";
    if (this.agentsCache[key]) return;
    this.agentsCache[key] = { loading: true, agents: [], failed: false };
    cx.spawn(async (cx) => {
      try {
        const agents = await knownAgents({ on: machine });
        this.agentsCache[key] = { loading: false, agents: agents.filter((a) => a.installed), failed: false };
        for (const a of this.agentsCache[key].agents) this.loadModels(machine, programOf(a.run), cx);
      } catch {
        this.agentsCache[key] = { loading: false, agents: [], failed: true };
      }
      cx.notify();
    });
  }

  // Shows the models found last time at once, then asks the tool again.
  loadModels(machine, program, cx) {
    const find = FINDERS[program];
    const key = `${machine ?? ""}|${program}`;
    if (!find || this.models[key]) return;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(`models.${key}`)) ?? {}; } catch {}
    this.models[key] = { loading: true, found: saved };
    cx.spawn(async (cx) => {
      try {
        const found = await find(machine);
        if (Object.keys(found).length) {
          this.models[key].found = found;
          localStorage.setItem(`models.${key}`, JSON.stringify(found));
        }
      } catch {}
      this.models[key].loading = false;
      cx.notify();
    });
  }

  // The models offered for the chosen agent: [{ family, name, model }], and the picked one.
  modelChoices(choice) {
    const program = programOf(choice?.run);
    const table = MODELS[program];
    if (!table) return { program, list: [], picked: null, loading: false };
    const state = this.models[`${this.machine ?? ""}|${program}`] ?? { loading: true, found: {} };
    const list = table.list
      .filter(([family]) => state.found[family])
      .map(([family, name]) => ({ family, name, model: state.found[family] }));
    const want = this.modelPick[program] ?? table.pick;
    const picked = list.find((m) => m.family === want) ?? list[0] ?? null;
    return { program, list, picked, loading: state.loading };
  }

  setMachine(machine, cx) {
    const next = machine ?? null;
    this.machine = next;
    this.loadAgents(next, cx);
  }

  spaceMatches(q) {
    const needle = q.trim().toLowerCase();
    if (!needle) return spaces();
    return spaces().filter((s) => s.name.toLowerCase().includes(needle) || (s.folder ?? "").toLowerCase().includes(needle));
  }

  rows() {
    const q = this.query.trim();
    const matching = this.spaceMatches(q);
    const rows = [];
    if (matching.length) {
      rows.push({ kind: "head", label: "Open spaces" });
      for (const space of matching) rows.push({ kind: "space", space });
    }
    if (q && matching.length === 0 && this.foldersQuery === q && this.foldersMachine === (this.machine ?? null) && this.folders.length) {
      rows.push({ kind: "head", label: "Folders" });
      for (const path of this.folders) rows.push({ kind: "folder", path, machine: this.machine });
    }
    return rows;
  }

  pickable() {
    return this.rows().filter((r) => r.kind !== "head");
  }

  choices() {
    const key = this.machine ?? "";
    const state = this.agentsCache[key] ?? { loading: false, agents: [], failed: false };
    const list = state.agents.map((a) => ({ key: `agent:${a.key}`, name: a.name, run: a.run }));
    return { state, list };
  }

  selectedChoice() {
    const { list } = this.choices();
    return list.find((c) => c.key === this.agentKey) ?? list[0] ?? null;
  }

  onQuery(cx) {
    this.query = this.where.value();
    this.at = 0;
    this.error = "";
    if (this.searchTask) {
      this.searchTask.cancel();
      this.searchTask = null;
    }
    this.searchSeq++;
    this.folderLoading = false;
    this.foldersError = false;
    const q = this.query.trim();
    if (!q || this.spaceMatches(q).length > 0) {
      this.folders = [];
      this.foldersQuery = "";
      this.foldersMachine = null;
      cx.notify();
      return;
    }
    this.queueFolderSearch(cx);
  }

  queueFolderSearch(cx) {
    const q = this.query.trim();
    if (!q || this.spaceMatches(q).length > 0) {
      cx.notify();
      return;
    }
    if (this.searchTask) this.searchTask.cancel();
    const seq = ++this.searchSeq;
    const machine = this.machine ?? null;
    this.folderLoading = true;
    this.foldersError = false;
    cx.notify();
    this.searchTask = cx.timer.after(250, (cx) => {
      if (seq !== this.searchSeq) return;
      this.searchTask = null;
      cx.spawn(async (cx) => {
        try {
          const { home: userHome, folders } = await findFolders(q, machine, this.homes);
          if (seq !== this.searchSeq) return;
          this.folders = folders;
          this.foldersHome = userHome;
          this.foldersQuery = q;
          this.foldersMachine = machine;
          this.foldersError = false;
        } catch {
          if (seq !== this.searchSeq) return;
          this.folders = [];
          this.foldersQuery = q;
          this.foldersMachine = machine;
          this.foldersError = true;
        }
        this.folderLoading = false;
        cx.notify();
      });
    });
  }

  pick(row, cx) {
    if (!row || row.kind === "head") return;
    this.cancelSearch();
    this.error = "";
    if (row.kind === "space") {
      this.target = { kind: "space", id: row.space.id, name: row.space.name, machine: row.space.machine ?? null };
      this.setMachine(this.target.machine, cx);
      cx.notify();
      this.handle.focus();
      cx.timer.after(100, () => this.brief.focus());
      return;
    }
    const machine = row.machine ?? null;
    this.target = { kind: "folder", folder: row.path, machine, home: this.foldersHome };
    this.setMachine(machine, cx);
    this.color = SWATCHES[spaces().length % SWATCHES.length];
    if (this.spaceName) this.spaceName.release();
    this.spaceName = InputState.new({ placeholder: `Name (default: ${base(row.path)})` });
    this.spaceNameText = "";
    this.spaceNameFocused = false;
    this.spaceName.on("change", (_e, cx) => {
      this.spaceNameText = this.spaceName.value();
      cx.notify();
    });
    this.spaceName.on("focus", (_e, cx) => { this.spaceNameFocused = true; cx.notify(); });
    this.spaceName.on("blur", (_e, cx) => { this.spaceNameFocused = false; cx.notify(); });
    cx.notify();
    this.handle.focus();
    cx.timer.after(100, () => this.spaceName.focus());
  }

  clearTarget(cx) {
    this.cancelSearch();
    this.target = null;
    this.error = "";
    this.setMachine(activeMachine(), cx);
    const q = this.query.trim();
    if (q && this.spaceMatches(q).length === 0) this.queueFolderSearch(cx);
    else cx.notify();
    this.handle.focus();
    cx.timer.after(100, () => this.where.focus());
  }

  move(delta, cx) {
    const list = this.pickable();
    if (!list.length) return;
    this.at = (this.at + delta + list.length) % list.length;
    const rows = this.rows();
    const row = list[this.at];
    const index = rows.indexOf(row);
    if (index >= 0) this.whereScroll.scroll_to_item(index);
    cx.notify();
  }

  start(cx) {
    if (this.started) return;
    const target = this.target;
    if (!target) {
      this.error = "Pick a space first.";
      cx.notify();
      return;
    }
    const agent = this.selectedChoice();
    if (!agent) {
      this.error = "No agent is available.";
      cx.notify();
      return;
    }
    const message = (this.brief.value() ?? "").trim();
    const task = message ? `${message}\n\n${NAMING_LINE}` : NAMING_LINE;
    const tabName = (this.tabName.value() ?? "").trim();
    const { program, picked } = this.modelChoices(agent);
    const argv = picked ? withModel(program, agent.run, picked.model) : agent.run;
    const overlay = props()?.overlay;
    if (target.kind === "space") {
      this.started = true;
      const args = { space: target.id, argv, task };
      if (tabName) args.name = tabName;
      closeOverlay(overlay);
      run("tab.new", args);
      this.showStarted();
      return;
    }
    const spaceName = (this.spaceName?.value() ?? "").trim() || base(target.folder);
    const folder = target.folder;
    const machine = target.machine ?? null;
    const color = this.color ?? SWATCHES[0];
    const args = { name: spaceName, folder, machine: machine ?? "", argv, task };
    if (tabName) args.tab = tabName;
    const before = new Set(spaces().map((s) => s.id));
    this.started = true;
    run("space.new", args);
    this.showStarted();
    const created = () => spaces().find((s) => !before.has(s.id) && s.name === spaceName
      && sameFolder(s.folder, folder) && (s.machine ?? null) === machine);
    const found = created();
    const save = (s) => setShared("space.colors", { ...(shared("space.colors") ?? {}), [s.id]: color });
    if (found) {
      save(found);
      closeOverlay(overlay);
      return;
    }
    // A remote space can show up a moment after space.new returns.
    cx.spawn(async (cx) => {
      for (let i = 0; i < 10; i++) {
        await cx.sleep(50);
        const space = created();
        if (space) {
          save(space);
          break;
        }
      }
      closeOverlay(overlay);
    });
  }

  // Opened from another view with `show`: go to that view, where the new tab is.
  showStarted() {
    const name = props()?.show;
    if (typeof name === "string" && name && shared("layout") !== name) run("layout.switch", { name });
  }

  key(e, cx) {
    if (e.key === "escape") {
      cx.stop_propagation();
      this.close();
      return;
    }
    // ⌘Enter on macOS, Ctrl+Enter elsewhere (Cmd is the Super key there).
    if (e.key === "enter" && (window()?.platform === "macos" ? e.modifiers.platform : e.modifiers.control)) {
      cx.stop_propagation();
      this.start(cx);
      return;
    }
    if (!this.target && (e.key === "down" || e.key === "up")) {
      cx.stop_propagation();
      this.move(e.key === "down" ? 1 : -1, cx);
      return;
    }
    if (!this.target && e.key === "enter" && !this.whereFocused) {
      cx.stop_propagation();
      this.pick(this.pickable()[this.at], cx);
    }
  }

  mark(name, fill, t, size = 18) {
    const ch = ([...((name ?? "").trim())][0] ?? "?").toUpperCase();
    return h_flex().size(size).flex_none().rounded(5).bg(fill).items_center().justify_center()
      .text_size(10.5).font_bold().text_color("#ffffff").child(ch);
  }

  colorFill(token, t) {
    const color = token ?? "ansi6";
    return color.startsWith("#") ? color : (MARK[color] ?? t[color] ?? t.ansi6);
  }

  ghostButton(id, label, action) {
    const t = theme();
    return h_flex().id(id).h(28).px(8).flex_none().items_center().rounded(6).cursor_pointer()
      .text_size(12).text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click(action)
      .child(label);
  }

  renderTarget(t, cx) {
    const target = this.target;
    if (target.kind === "space") {
      const space = spaces().find((s) => s.id === target.id) ?? { name: target.name, machine: target.machine };
      const token = (shared("space.colors") ?? {})[target.id] ?? "ansi6";
      return h_flex().id("where-target").p(10).gap(8).items_center().rounded(6).border(1).border_color(t.input).bg(t.surface)
        .child(this.mark(space.name, this.colorFill(token, t), t))
        .child(div().flex_none().font_semibold().text_color(t.foreground).child(space.name))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child("adds a tab to this space"))
        .child(this.ghostButton("where-change", "Change", (_e, cx) => { cx.stop_propagation(); this.clearTarget(cx); }));
    }
    const preview = (this.spaceNameText ?? "").trim() || base(target.folder);
    const where = `${target.machine ? `${target.machine}:` : ""}${displayPath(target.folder, target.home)}`;
    return v_flex().id("where-target").p(10).gap(8).rounded(6).border(1).border_color(t.accent).bg(t.surface)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_none().text_size(12).text_color(t.dim).child("New space in"))
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(where))
        .child(div().flex_none().text_size(12).text_color(t.dim).child("made when you start"))
        .child(this.ghostButton("where-change", "Change", (_e, cx) => { cx.stop_propagation(); this.clearTarget(cx); })))
      .child(h_flex().gap(8).items_center()
        .child(this.mark(preview, this.colorFill(this.color, t), t))
        .child(Input.new(this.spaceName).flex_1().min_w(0).h(32).px(10).items_center().rounded(6).border(1)
          .border_color(this.spaceNameFocused ? t.accent : t.input).bg(t.background).text_size(13).text_color(t.foreground))
        .child(h_flex().gap(4).items_center().flex_none().children(SWATCHES.map((token) =>
          h_flex().id(`swatch-${token}`).size(18).flex_none().items_center().justify_center().rounded(4).bg(t[token]).cursor_pointer()
            .border(2).border_color(token === this.color ? t.foreground : "#00000000")
            .on_click((_e, cx) => { this.color = token; cx.notify(); })))));
  }

  renderWhere(t, cx) {
    if (this.target) return this.renderTarget(t, cx);
    const rows = this.rows();
    const pickable = rows.filter((r) => r.kind !== "head");
    if (this.at >= pickable.length) this.at = 0;
    if (this.at < 0) this.at = 0;
    const selected = pickable[this.at];
    let pickIndex = 0;
    const items = rows.map((row) => {
      if (row.kind === "head") {
        return div().flex_none().px(8).pt(8).pb(4).text_size(11).text_color(t.dim).child(row.label);
      }
      const idx = pickIndex++;
      const on = row === selected;
      if (row.kind === "space") {
        const s = row.space;
        const token = (shared("space.colors") ?? {})[s.id] ?? "ansi6";
        return h_flex().id(`where-space-${s.id}`).h(30).px(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer()
          .when(on, (el) => el.bg(t.selected))
          .when(!on, (el) => el.hover((x) => x.bg(t.hover)))
          .on_click((_e, cx) => { this.at = idx; this.pick(row, cx); })
          .child(this.mark(s.name, this.colorFill(token, t), t))
          .child(div().flex_1().min_w(0).truncate().text_color(on ? t.foreground : t.muted).child(s.name))
          .when(Boolean(s.machine), (el) => el.child(div().flex_none().px(4).h(18).items_center().rounded(4).border(1).border_color(t.border)
            .text_size(11).text_color(t.dim).child(s.machine)))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(`${s.tabs.length} ${s.tabs.length === 1 ? "tab" : "tabs"} · add a tab`));
      }
      const label = `${row.machine ? `${row.machine}:` : ""}${displayPath(row.path, this.foldersHome)}`;
      return h_flex().id(`where-folder-${idx}`).h(30).px(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer()
        .when(on, (el) => el.bg(t.selected))
        .when(!on, (el) => el.hover((x) => x.bg(t.hover)))
        .on_click((_e, cx) => { this.at = idx; this.pick(row, cx); })
        .child(div().w(18).flex_none().items_center().justify_center().text_size(12).text_color(t.dim).child("+"))
        .child(div().flex_1().min_w(0).truncate().text_color(on ? t.foreground : t.muted).child(label))
        .child(div().flex_none().text_size(11).text_color(t.dim).child("new space"));
    });
    const q = this.query.trim();
    if (!items.length) {
      const note = this.folderLoading ? "Searching folders…"
        : this.foldersError ? "Could not search folders."
        : q ? `No folder matches "${q}".`
        : "No spaces are open. Type a folder name or path to make one.";
      items.push(div().flex_none().px(8).py(6).text_size(12).text_color(t.dim).child(note));
    }
    const heights = rows.reduce((n, r) => n + (r.kind === "head" ? 26 : 30), 0);
    const listHeight = Math.min(160, Math.max(32, heights));
    return v_flex().flex_none().gap(0)
      .child(div().flex_none().pb(8).text_size(12).line_height("17px").text_color(t.dim)
        .child("Pick an open space and the agent starts in a new tab there. For a new space, type a folder name or path and pick the folder."))
      .child(Input.new(this.where).h(32).px(10).items_center().rounded(6).border(1)
        .border_color(this.whereFocused ? t.accent : t.input).bg(t.background).text_size(13).text_color(t.foreground))
      // The frame keeps its padding; only the rows inside scroll.
      .child(v_flex().mt(8).h(listHeight + 10).py(4).rounded(8).overflow_hidden().border(1).border_color(t.border)
        .child(v_flex().id("where-list").flex_1().min_h(0).px(4)
          .overflow_y_scrollbar().track_scroll(this.whereScroll).children(items)));
  }

  renderAgentChip(t, choice, selected, cx) {
    return h_flex().id(`agent-${choice.key}`).h(28).px(10).flex_none().items_center().rounded(6).cursor_pointer().border(1)
      .border_color(selected ? t.accent : t.border)
      .bg(selected ? t.selected : t.raised)
      .text_size(12).text_color(selected ? t.foreground : t.muted)
      .when(!selected, (el) => el.hover((s) => s.border_color(t.dim).text_color(t.foreground)))
      .tooltip(choice.name)
      .on_click((_e, cx) => { this.agentKey = choice.key; this.error = ""; cx.notify(); })
      .child(choice.name);
  }

  renderModelChip(t, program, m, selected) {
    return h_flex().id(`model-${m.family}`).h(28).px(10).flex_none().items_center().rounded(6).cursor_pointer().border(1)
      .border_color(selected ? t.accent : t.border)
      .bg(selected ? t.selected : t.raised)
      .text_size(12).text_color(selected ? t.foreground : t.muted)
      .when(!selected, (el) => el.hover((s) => s.border_color(t.dim).text_color(t.foreground)))
      .tooltip(m.model)
      .on_click((_e, cx) => { this.modelPick[program] = m.family; cx.notify(); })
      .child(m.name);
  }

  render(cx) {
    const t = theme();
    const target = this.target;
    const title = target
      ? target.kind === "space" ? `New tab in ${target.name}` : "New space"
      : "New";
    const { state: agentState, list: agentChoices } = this.choices();
    const chosen = this.selectedChoice();
    const label = (text) => div().flex_none().pt(12).pb(4).text_size(11).text_color(t.dim).child(text);
    const body = [];
    body.push(div().flex_none().text_size(11).text_color(t.dim).child(target?.kind === "folder" ? "New space" : "Space"));
    body.push(div().flex_none().h(4));
    body.push(this.renderWhere(t, cx));
    body.push(label("Agent"));
    if (agentChoices.length) {
      body.push(h_flex().flex_wrap().gap(6).flex_none()
        .children(agentChoices.map((choice) => this.renderAgentChip(t, choice, choice.key === chosen?.key, cx))));
    } else if (agentState.loading) {
      body.push(div().flex_none().py(4).text_size(12).text_color(t.dim).child("Checking installed agents…"));
    } else if (agentState.failed) {
      body.push(div().flex_none().py(4).text_size(12).text_color(t.dim).child("Could not check installed agents."));
    } else {
      body.push(div().flex_none().py(4).text_size(12).text_color(t.dim).child("No installed agents found."));
    }
    const models = this.modelChoices(chosen);
    if (models.list.length) {
      body.push(h_flex().flex_none().pt(12).pb(4).gap(6).items_center().text_size(11).text_color(t.dim)
        .child("Model")
        .child(div().text_color(t.muted).child(models.picked.model)));
      body.push(h_flex().flex_wrap().gap(6).flex_none().children(models.list.map((m) => this.renderModelChip(t, models.program, m, m === models.picked))));
    } else if (models.loading && MODELS[models.program]) {
      body.push(label("Model"));
      body.push(div().flex_none().py(4).text_size(12).text_color(t.dim).child("Finding the newest models…"));
    }
    body.push(label("First message"));
    body.push(Textarea.new(this.brief).flex_none().h(84).px(10).py(8).rounded(6).border(1)
      .border_color(this.briefFocused ? t.accent : t.input).bg(t.background).text_size(12).text_color(t.foreground));
    body.push(label("Tab name"));
    body.push(Input.new(this.tabName).flex_none().h(32).px(10).items_center().rounded(6).border(1)
      .border_color(this.tabNameFocused ? t.accent : t.input).bg(t.background).text_size(13).text_color(t.foreground));
    if (this.error) body.push(div().flex_none().pt(8).text_size(12).text_color(t.blocked).child(this.error));

    const canStart = Boolean(target) && Boolean(chosen) && !this.started;
    const button = (id, text, primary, action, enabled = true) => h_flex().id(id).h(28).px(12).flex_none().items_center().rounded(6)
      .border(1).border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
      .text_color(primary ? t.solid_foreground : t.foreground).text_size(12).cursor_pointer()
      .when(!enabled, (el) => el.opacity(0.5))
      .when(enabled, (el) => el.hover((s) => s.opacity(0.88)))
      .on_click((_e, cx) => { if (enabled) action(cx); })
      .child(text);

    return v_flex().id("new-dialog").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .size_full().min_h(0).p(16).bg(t.popover).text_size(13)
      .child(div().flex_none().pb(4).text_size(14).font_semibold().text_color(t.foreground).child(title))
      .child(v_flex().id("new-body").flex_1().min_h(0).overflow_y_scrollbar().children(body))
      .child(h_flex().flex_none().pt(12).items_center().justify_between()
        .child(div().min_w(0).flex_1().pr(8).text_size(11).text_color(t.dim).child(`↑↓ and Enter to pick · ${window()?.platform === "macos" ? "⌘Enter" : "Ctrl+Enter"} to start · Esc to cancel`))
        .child(h_flex().gap(8).flex_none()
          .child(button("new-cancel", "Cancel", false, () => this.close()))
          .child(button("new-start", "Start", true, (cx) => this.start(cx), canStart))));
  }
}
