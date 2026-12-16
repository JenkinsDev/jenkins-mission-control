// Chat manager for the bridge.
//
// Usage:
//   const chats = createChats({
//     onItems(chat, items) { /* send {event:"chat", data:{chat, items}} */ },
//     resolveTerminal(terminal) -> {program, pid, cwd, title, startedAt}, // optional
//     folders: { claude: {sessionsDir, projectsDir}, codex: {...}, opencode: {...} },
//   });
//   await chats.open({terminal, limit?, program?, pid?, cwd?, title?, startedAt?}) -> {chat, items, more, source}
//   await chats.older({chat, before, limit?}) -> {items, more}
//   await chats.item({chat, id}) -> item
//   await chats.close({chat}) -> {}
//
// Opens are counted per chat and the reader is closed when the last one closes.
// Every open matches again. A different session replaces the reader under the
// same chat id. If the match fails while the program and pid are unchanged, the
// current reader is kept. `source` returned to the phone is {program, sessionId}.
//
// Codex and OpenCode readers are imported only when a terminal uses them.
// Errors carry `.code` (not_found, unsupported, unavailable).

import { randomUUID } from 'node:crypto';

const LOADERS = {
  claude: async () => {
    const mod = await import('./claude.mjs');
    return { match: mod.matchClaude, open: mod.openClaude };
  },
  codex: async () => {
    const mod = await import('./codex.mjs');
    return { match: mod.matchCodex, open: mod.openCodex };
  },
  opencode: async () => {
    const mod = await import('./opencode.mjs');
    return { match: mod.matchOpencode, open: mod.openOpencode };
  },
};

function chatError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function publicSource(source, program) {
  return {
    program: source?.program ?? program,
    sessionId: source?.sessionId ?? null,
  };
}

function pidText(value) {
  return value === undefined || value === null ? null : String(value);
}

export function createChats({ onItems, resolveTerminal, folders = {} } = {}) {
  const chats = new Map();
  const locks = new Map();

  function withLock(chatId, task) {
    const previous = locks.get(chatId) ?? Promise.resolve();
    const run = previous.then(task, task);
    const settled = run.then(() => {}, () => {});
    locks.set(chatId, settled);
    settled.then(() => {
      if (locks.get(chatId) === settled) locks.delete(chatId);
    });
    return run;
  }

  async function matchSource({ terminal, program, pid, cwd, title, startedAt, folderOptions }) {
    let readerModule;
    try {
      readerModule = await LOADERS[program]();
    } catch {
      throw chatError('unavailable', `Chat reader for ${program} is not available.`);
    }
    const source = await readerModule.match({
      terminal,
      pid,
      cwd,
      title,
      startedAt,
      ...folderOptions,
    });
    return { readerModule, source };
  }

  async function openReader(chatId, entry, readerModule, source, folderOptions) {
    const sentinel = {};
    let boundReader = sentinel;
    const reader = await readerModule.open(source, {
      ...folderOptions,
      onItems: (list) => {
        if (entry.closed || entry.reader !== boundReader) return;
        if (onItems) onItems(chatId, list);
      },
    });
    boundReader = reader;
    return reader;
  }

  function identityChanged(entry, program, pid) {
    const sourceProgram = entry.source?.program ?? entry.program;
    if (program && sourceProgram && program !== sourceProgram) return true;
    const requestedPid = pidText(pid);
    const currentPid = pidText(entry.source?.pid ?? entry.pid);
    if (requestedPid !== null && currentPid !== null && requestedPid !== currentPid) return true;
    return false;
  }

  function sameSession(entry, source, program) {
    const oldProgram = entry.source?.program ?? entry.program;
    const newProgram = source?.program ?? program;
    if (oldProgram && newProgram && oldProgram !== newProgram) return false;
    const oldSession = entry.source?.sessionId ?? null;
    const newSession = source?.sessionId ?? null;
    if (oldSession !== null || newSession !== null) return oldSession === newSession;
    return (entry.source?.path ?? null) === (source?.path ?? null);
  }

  function bindEntry(entry, source, program, pid) {
    entry.source = source;
    entry.program = source?.program ?? program;
    entry.pid = source?.pid ?? pid;
  }

  async function open({
    terminal,
    limit = 60,
    program: programArg,
    pid: pidArg,
    cwd: cwdArg,
    title: titleArg,
    startedAt: startedAtArg,
  } = {}) {
    let resolved = {};
    if (resolveTerminal && terminal !== undefined && terminal !== null) {
      resolved = (await resolveTerminal(terminal)) ?? {};
    }
    const program = programArg ?? resolved.program ?? resolved.chat;
    if (!program) throw chatError('unsupported', 'This terminal has no chat reader.');
    if (!LOADERS[program]) throw chatError('unsupported', `No chat reader for ${program}.`);
    const pid = pidArg ?? resolved.pid ?? resolved.foregroundPid ?? terminal?.pid;
    const cwd = cwdArg ?? resolved.cwd ?? terminal?.cwd;
    const title = titleArg ?? resolved.title ?? terminal?.title;
    const startedAt = startedAtArg ?? resolved.startedAt ?? terminal?.startedAt;
    const chatId =
      terminal !== undefined && terminal !== null ? `chat:${String(terminal)}` : randomUUID();
    const folderOptions = folders[program] ?? {};

    return withLock(chatId, async () => {
      let entry = chats.get(chatId);
      const sameIdentity = entry ? !identityChanged(entry, program, pid) : false;
      let matched = null;
      let matchError = null;
      try {
        matched = await matchSource({
          terminal,
          program,
          pid,
          cwd,
          title,
          startedAt,
          folderOptions,
        });
      } catch (error) {
        matchError = error;
      }

      if (!entry) {
        if (matchError) throw matchError;
        if (!matched?.source) throw chatError('not_found', `No ${program} session found for this terminal.`);
        const fresh = {
          id: chatId,
          source: null,
          reader: null,
          opens: 0,
          closed: false,
          program: null,
          pid: null,
        };
        try {
          const reader = await openReader(chatId, fresh, matched.readerModule, matched.source, folderOptions);
          bindEntry(fresh, matched.source, program, pid);
          fresh.reader = reader;
        } catch (error) {
          fresh.closed = true;
          fresh.reader?.close?.();
          throw error;
        }
        chats.set(chatId, fresh);
        entry = fresh;
      } else if (matched?.source) {
        if (identityChanged(entry, program, pid) || !sameSession(entry, matched.source, program)) {
          const oldReader = entry.reader;
          entry.reader = null;
          oldReader?.close?.();
          try {
            const reader = await openReader(chatId, entry, matched.readerModule, matched.source, folderOptions);
            bindEntry(entry, matched.source, program, pid);
            entry.reader = reader;
          } catch (error) {
            entry.closed = true;
            chats.delete(chatId);
            throw error;
          }
        }
      } else if (!sameIdentity) {
        const oldReader = entry.reader;
        entry.reader = null;
        oldReader?.close?.();
        entry.closed = true;
        chats.delete(chatId);
        if (matchError) throw matchError;
        throw chatError('not_found', `No ${program} session found for this terminal.`);
      }

      entry.opens += 1;
      try {
        const { items, more } = await entry.reader.latest(limit);
        return {
          chat: chatId,
          items,
          more,
          source: publicSource(entry.source, entry.program),
        };
      } catch (error) {
        entry.opens = Math.max(0, entry.opens - 1);
        if (entry.opens === 0) {
          entry.closed = true;
          chats.delete(chatId);
          entry.reader?.close?.();
        }
        throw error;
      }
    });
  }

  async function older({ chat: chatId, before, limit = 60 } = {}) {
    const chat = chats.get(chatId);
    if (!chat) throw chatError('not_found', 'Chat is not open.');
    return chat.reader.older(before, limit);
  }

  async function item({ chat: chatId, id } = {}) {
    const chat = chats.get(chatId);
    if (!chat) throw chatError('not_found', 'Chat is not open.');
    const found = await chat.reader.item(id);
    if (!found) throw chatError('not_found', 'Item was not found.');
    return found;
  }

  async function close({ chat: chatId } = {}) {
    if (chatId === undefined || chatId === null) return {};
    return withLock(chatId, async () => {
      const chat = chats.get(chatId);
      if (!chat) return {};
      chat.opens = Math.max(0, chat.opens - 1);
      if (chat.opens > 0) return {};
      chat.closed = true;
      chats.delete(chatId);
      chat.reader?.close?.();
      return {};
    });
  }

  function closeAll() {
    for (const chat of chats.values()) {
      chat.closed = true;
      chat.reader?.close?.();
    }
    chats.clear();
  }

  return { open, older, item, close, closeAll };
}
