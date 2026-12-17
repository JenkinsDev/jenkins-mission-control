// Wire types from features/mobile/notes/contract.md.

export type ErrorCode =
  | "invalid"
  | "not_found"
  | "conflict"
  | "blocked"
  | "unavailable"
  | "unsupported"
  | "internal";

export interface RpcErrorBody {
  code: ErrorCode | string;
  message: string;
}

export interface WireRequest {
  id: number;
  method: string;
  params?: unknown;
}

export interface WireResponse {
  id: number;
  result?: unknown;
  error?: RpcErrorBody;
}

export interface WireEvent {
  event: string;
  data?: unknown;
}

export interface EnvironmentInfo {
  id: string;
  name: string;
  platform?: string | null;
  version?: string | null;
}

export interface Tab {
  id: string;
  name: string;
  terminals: string[];
}

export interface Space {
  id: string;
  name: string;
  folder: string;
  color?: string | null;
  tabs: Tab[];
}

export type TerminalStatus = "working" | "blocked" | "done" | "idle" | "error" | null;
export type ChatProgram = "claude" | "codex" | "opencode";

export interface Terminal {
  address: string;
  parent: string | null;
  space: string | null;
  tab: string | null;
  name: string | null;
  title: string;
  cwd: string;
  startedAt: number | null;
  program: string | null;
  template: string | null;
  status: TerminalStatus;
  statusKind?: string | null;
  message?: string | null;
  progress?: number | null;
  since: number | null;
  cols: number | null;
  rows: number | null;
  chat: ChatProgram | null;
}

export interface StarterModel {
  family: string;
  name: string;
  model: string;
}

export interface Starter {
  id: string;
  name: string;
  template: string | null;
  command: string[];
  models?: StarterModel[];
  pick?: string;
}

export interface State {
  at: number;
  environment: EnvironmentInfo;
  spaces: Space[];
  terminals: Terminal[];
  starters: Starter[];
  kanban: { available: boolean };
}

export type ChatKind =
  | "user"
  | "assistant"
  | "thinking"
  | "tool"
  | "question"
  | "agent"
  | "notice";

export interface QuestionOption {
  label: string;
  description?: string | null;
}

export interface QuestionPrompt {
  id: string;
  header: string;
  text: string;
  multi?: boolean;
  options: QuestionOption[];
}

export interface MenuOption {
  key: string;
  label: string;
  description: string;
  checked: boolean;
}

/** What a blocked agent is asking, read from its screen by the bridge. */
export interface WaitingMenu {
  id: string;
  kind: "question" | "approval" | "review";
  text: string;
  detail: string;
  multi: boolean;
  more: boolean;
  typed: string | null;
  options: MenuOption[];
}

export interface QuestionInfo {
  questions: QuestionPrompt[];
  answers?: Record<string, string | string[]> | null;
  /** "message": the next message answers it. Otherwise it waits in the terminal. */
  reply?: string | null;
}

export interface ToolDetail {
  input?: string;
  output?: string;
  diff?: string;
}

export interface ToolInfo {
  name: string;
  title: string;
  status: "running" | "ok" | "error";
  added?: number;
  removed?: number;
  detail?: ToolDetail;
}

export interface ChatSource {
  program: string | null;
  sessionId: string | null;
}

export interface ChatItem {
  id: string;
  at: number;
  kind: ChatKind;
  text?: string;
  clipped?: boolean;
  tool?: ToolInfo;
  question?: QuestionInfo;
  from?: string | null;
  images?: number | null;
}

export interface HelloResult {
  environment: EnvironmentInfo;
  features: string[];
}

export interface ChatOpenParams {
  terminal: string;
  limit?: number;
}

export interface ChatOpenResult {
  chat: string;
  items: ChatItem[];
  more: boolean;
  source: ChatSource | null;
}

export interface ChatEventData {
  chat: string;
  items: ChatItem[];
}

export interface ChatOlderParams {
  chat: string;
  before: string;
  limit?: number;
}

export interface ChatOlderResult {
  items: ChatItem[];
  more: boolean;
}

export interface ChatItemParams {
  chat: string;
  id: string;
}

export interface ChatCloseParams {
  chat: string;
}

export interface AgentSendParams {
  terminal: string;
  text: string;
  files?: string[];
  clientId: string;
}

export interface AgentSendResult {
  status: string | null;
  started: boolean | null;
}

export interface AgentKeysParams {
  terminal: string;
  keys: string[];
}

export interface AgentInterruptResult {
  outcome: string | null;
}

export interface AgentUploadResult {
  path: string;
}

export interface AgentUploadParams {
  terminal: string;
  name: string;
  data: string;
}

export interface AgentCloseParams {
  terminal: string;
}

export interface AgentStartParams {
  space?: string;
  folder?: string;
  command: string[] | string;
  model?: string;
  message?: string;
  name?: string;
}

export interface AgentStartMessage {
  sent: boolean;
  reason: string | null;
}

export interface AgentStartResult {
  terminal: string;
  message: AgentStartMessage | null;
}

export interface TerminalOpenParams {
  terminal: string;
  cols: number;
  rows: number;
  mode: "watch" | "control";
  history?: number;
}

export interface TerminalOpenResult {
  stream: number;
  cols: number;
  rows: number;
}

export interface TerminalInputParams {
  stream: number;
  data: string;
}

export interface TerminalResizeParams {
  stream: number;
  cols: number;
  rows: number;
}

export interface TerminalSizeData {
  stream: number;
  cols: number;
  rows: number;
}

export interface TerminalClosedData {
  stream: number;
  reason: string | null;
}

export interface RenameParams {
  id: string;
  name: string;
}

export interface SpaceCreateParams {
  name?: string;
  folder?: string;
}

export interface SpaceCreateResult {
  space: string;
  tab: string;
  terminal: string;
  /** False when Herdr had not taken the space in yet, so the name and folder were not written. */
  named: boolean;
}

export interface FolderInfo {
  path: string;
  name: string;
  git: boolean;
}

export interface FoldersSearchResult {
  folders: FolderInfo[];
}

export interface KanbanRequestParams {
  method: string;
  path: string;
  body?: unknown;
}

export interface KanbanResponse {
  status: number;
  body: unknown;
}

export interface KanbanEventData {
  rev: number;
}

export interface UsageLimitDoc {
  name?: string;
  left?: number;
  resets_at?: number | null;
}

export interface UsageAccountDoc {
  tool?: string;
  account?: string | null;
  plan?: string | null;
  state?: string;
  error?: string | null;
  at?: number | null;
  limits?: UsageLimitDoc[];
}

export interface UsageDoc {
  at?: number | null;
  accounts?: UsageAccountDoc[];
}

export interface FileReadResult {
  path: string;
  name: string;
  text: string;
  size: number;
  truncated: boolean;
}

export interface WebOpenResult {
  url: string;
}

export interface BinaryFrame {
  stream: number;
  bytes: Uint8Array;
}

// Binary frames: [stream u32 LE][bytes].
export function decodeBinaryFrame(data: ArrayBuffer | ArrayBufferView): BinaryFrame | null {
  let bytes: Uint8Array;
  if (data instanceof ArrayBuffer) {
    bytes = new Uint8Array(data);
  } else if (ArrayBuffer.isView(data)) {
    bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  } else {
    return null;
  }
  if (bytes.byteLength < 4) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, 4);
  const stream = view.getUint32(0, true);
  return { stream, bytes: bytes.subarray(4) };
}

// Stable string key for a terminal on one machine.
export function terminalKey(environment: string, address: string): string {
  return `${environment}:${address}`;
}

export function splitTerminalKey(key: string): { environment: string; terminal: string } | null {
  const colon = key.indexOf(":");
  if (colon <= 0 || colon === key.length - 1) return null;
  return { environment: key.slice(0, colon), terminal: key.slice(colon + 1) };
}
