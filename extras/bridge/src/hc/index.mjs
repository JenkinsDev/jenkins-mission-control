// Herdr core client for the bridge.
//
// Usage:
//   const hc = createHc({ socketPath?, sharedPath?, log? })
//
// `socketPath` overrides the core socket path (default: the same rules `hc`
// uses: HC_SOCKET, config `socket`, XDG runtime/state, HC_SESSION).
// `sharedPath` overrides the herdr-app shared.json path (default:
// `$XDG_CONFIG_HOME/herdr-app/shared.json` or `~/.config/herdr-app/shared.json`).
// `log(text)` is optional and must never receive terminal output or message text.
//
// Contract methods, grouped by namespace:
//   hc.agent.send({terminal, text, files?, clientId}) -> {status, started}
//   hc.agent.keys({terminal, keys}) -> {}
//   hc.agent.menu({terminal}) -> {menu}
//   hc.agent.choose({terminal, menu, picks, text?}) -> {chosen, menu}
//   hc.agent.interrupt({terminal}) -> {outcome}
//   hc.agent.upload({terminal, name, data}) -> {path}
//   hc.agent.close({terminal}) -> {}          // ends it and every helper under it
//   hc.agent.start({space?, folder?, command, model?, message?, name?})
//     -> {terminal, message}
//     `message` is null when no message was given (and none was added), else
//     {sent, reason}. Agents with a chat kind (claude, codex, opencode) and
//     templates always get the desktop naming line appended, so they return
//     {sent, reason} even without a caller message. Chat agents get the
//     message on their command line; other programs get terminal.send.
//   hc.terminal.open({terminal, cols, rows, mode, history?}) -> {stream, cols, rows}
//   hc.terminal.input({stream, data}) -> {}
//   hc.terminal.resize({stream, cols, rows}) -> {}
//   hc.terminal.close({stream}) -> {}
//   hc.terminal.pause(stream) -> {}           // hold output credit; data still arrives
//   hc.terminal.resume(stream) -> {}          // send the held credit in one go
//   hc.space.rename({id, name}) -> {}
//   hc.space.create({name?, folder?}) -> {space, tab, terminal, named}
//     Starts a login shell in a new space. `named` is false when Herdr had not
//     taken the space in within about 5 seconds, so the name and folder were
//     not written.
//   hc.tab.rename({id, name}) -> {}
//   hc.folders.search({query}) -> {folders: [{path, name, git}]}
//   hc.terminalInfo(address) -> {terminal, pid, cwd, chat, title, startedAt} or null
//     `terminal` is the State terminal entry, `pid` the foreground process id
//     when there is one else the terminal's pid; cwd and chat match State;
//     title is the raw terminal title and startedAt is created_ms.
//
// Callbacks:
//   hc.onState(fn)
//     fn(state) where `state` is the contract State (see features/mobile/notes/
//     contract.md). Called immediately with the current state when one exists,
//     then after every change. The server does the 150 ms per-phone throttle.
//   hc.onTerminal(fn)
//     fn(event), one of:
//       {stream, kind: "data", data: Buffer}
//       {stream, kind: "size", cols, rows}
//       {stream, kind: "closed", reason}
//     `stream` is the number returned by hc.terminal.open.
//   Both return an unsubscribe function.
//
// hc.close() stops reconnecting and closes the core connection.

import { createClient } from "./client.mjs";
import { createState } from "./state.mjs";
import { createTerminals } from "./terminals.mjs";
import { createActions } from "./actions.mjs";
import { createMenus } from "./menu.mjs";

export function createHc({ socketPath, sharedPath, log, lookups } = {}) {
  const client = createClient({ socketPath, log });
  const terminals = createTerminals({ client, log });
  const state = createState({ client, sharedPath, log, lookups });
  const actions = createActions({
    client,
    terminals,
    log,
    getStarters: () => state.starters(),
    onState: (fn) => state.onState(fn),
  });
  const menus = createMenus({ client });
  return {
    agent: {
      send: actions.agentSend,
      keys: actions.agentKeys,
      menu: menus.menu,
      choose: menus.choose,
      interrupt: actions.agentInterrupt,
      upload: actions.agentUpload,
      close: actions.agentClose,
      start: actions.agentStart,
    },
    terminal: {
      open: terminals.open,
      input: terminals.input,
      resize: terminals.resize,
      close: terminals.close,
      pause: terminals.pause,
      resume: terminals.resume,
    },
    space: { rename: actions.spaceRename, create: actions.spaceCreate },
    tab: { rename: actions.tabRename },
    folders: { search: actions.foldersSearch },
    terminalInfo: (address) => state.terminalInfo(address),
    onState: (fn) => state.onState(fn),
    onTerminal: (fn) => terminals.onTerminal(fn),
    close: () => {
      state.close();
      terminals.closeAll();
      client.close();
    },
  };
}
