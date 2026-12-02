import { validateAnnotation } from "../core/validation";
import { applyPdfSidebarDrafts } from "../core/sidebar";
import type {
  PdfFocusResult, PdfNoteDraft, PdfReaderRequest, PdfSidebarCommand, PdfSidebarCommandMessage,
  PdfSidebarDraftChange, PdfSidebarDraftMessage, PdfSidebarState, PdfSidebarUpdate,
} from "../core/sidebar";
import type { NativePdfAnnotation, PdfAnnotation } from "../core/pdf-types";
import { hasOnly } from "./data/validation";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Reader = { port: chrome.runtime.Port; state?: PdfSidebarState | null };
type Sidebar = { port: chrome.runtime.Port; tabId?: number };

const onlyKeys = (value: Record<string, unknown>, keys: string[]): boolean => hasOnly(value, [], keys);
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
}
const text = (value: unknown, max: number, empty = true): value is string =>
  typeof value === "string" && value.length <= max && (empty || value.trim().length > 0);
const identifier = (value: unknown): value is string =>
  text(value, 128, false) && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value);
const tabId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
function ownPage(sender: chrome.runtime.MessageSender | undefined, path: string): boolean {
  if (sender?.id !== chrome.runtime.id || typeof sender.url !== "string") return false;
  try {
    const url = new URL(sender.url), own = new URL(chrome.runtime.getURL(path));
    return !url.username && !url.password && url.protocol === own.protocol && url.host === own.host && url.pathname === own.pathname;
  } catch { return false; }
}
function pdfRecord(value: unknown, pageUrl: string): PdfAnnotation | undefined {
  try {
    const record = validateAnnotation(value);
    if ((record.kind === "pdf-text" || record.kind === "pdf-area") && record.pageUrl === pageUrl) return record;
  } catch { /* Malformed port input is ignored at this boundary. */ }
  return undefined;
}
function noteDraft(value: unknown, pageUrl: string, id: string): PdfNoteDraft | undefined {
  if (!object(value) || !onlyKeys(value, ["note", "tags", "color", "base", "editing"]) ||
    !text(value.note, 10_000) || !text(value.tags, 10_000) ||
    typeof value.color !== "string" || !/^#[0-9a-f]{6}$/i.test(value.color) || typeof value.editing !== "boolean") return;
  const base = pdfRecord(value.base, pageUrl);
  if (!base || base.id !== id) return;
  return { note: value.note, tags: value.tags, color: value.color, base, editing: value.editing };
}
function readDraftChanges(message: Record<string, unknown>, state: PdfSidebarState): PdfSidebarDraftMessage | undefined {
  if (!onlyKeys(message, ["type", "pageUrl", "sessionId", "changes", "ack"]) ||
    message.pageUrl !== state.pageUrl || message.sessionId !== state.sessionId ||
    (message.ack !== undefined && !text(message.ack, 128, false)) ||
    !Array.isArray(message.changes) || message.changes.length > 50) return;
  const changes: PdfSidebarDraftChange[] = [];
  const ids = new Set<string>();
  for (const patch of message.changes) {
    if (!object(patch) || !onlyKeys(patch, ["id", "draft", "conflict"]) || !identifier(patch.id) ||
      ids.has(patch.id) || (patch.conflict !== undefined && typeof patch.conflict !== "boolean")) return;
    const draft = patch.draft === undefined ? undefined : noteDraft(patch.draft, state.pageUrl, patch.id);
    if (patch.draft !== undefined && !draft) return;
    ids.add(patch.id);
    changes.push({ id: patch.id, draft, conflict: patch.conflict as boolean | undefined });
  }
  return { type: "drafts", pageUrl: state.pageUrl, sessionId: state.sessionId, changes,
    ...(message.ack === undefined ? {} : { ack: message.ack }) };
}
function originalNote(value: unknown, reply = false): value is Record<string, unknown> {
  if (!object(value) || !text(value.id, 512, false) || !text(value.subtype, 128, false) || !text(value.contents, 1_000_000) ||
    (value.author !== undefined && !text(value.author, 4096)) ||
    (value.inReplyTo !== undefined && !text(value.inReplyTo, 512, false)) || (value.replyType !== undefined && !text(value.replyType, 64, false))) return false;
  for (const name of ["createdAt", "updatedAt"]) {
    const date = value[name];
    if (date !== undefined) {
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(date) || !Number.isFinite(Date.parse(date))) return false;
      const canonical = new Date(date).toISOString();
      if (date !== canonical && date !== canonical.replace(".000Z", "Z")) return false;
    }
  }
  return !reply || onlyKeys(value, ["id", "subtype", "contents", "author", "createdAt", "updatedAt", "inReplyTo", "replyType"]);
}
function originalRecord(value: unknown, hash: string): NativePdfAnnotation | undefined {
  if (!originalNote(value) || !onlyKeys(value, ["key", "documentHash", "pageNumber", "id", "subtype",
    "contents", "author", "createdAt", "updatedAt", "rect", "color", "replies", "inReplyTo", "replyType"]) ||
    value.documentHash !== hash || !Number.isSafeInteger(value.pageNumber) || (value.pageNumber as number) < 1 ||
    value.key !== `${hash}:${value.pageNumber}:${value.id}`) return;
  if (value.rect !== undefined && (!Array.isArray(value.rect) || value.rect.length !== 4 || !value.rect.every((entry) => typeof entry === "number" && Number.isFinite(entry)))) return;
  if (value.color !== undefined && (!Array.isArray(value.color) || value.color.length !== 3 || !value.color.every((entry) => Number.isInteger(entry) && entry >= 0 && entry <= 255))) return;
  if (value.replies !== undefined && (!Array.isArray(value.replies) || value.replies.length > 500 || !value.replies.every((entry) => originalNote(entry, true)))) return;
  return value as NativePdfAnnotation;
}
const STATE_KEYS = [
  "pageUrl", "sessionId", "fileName", "records", "totalCount", "drafts", "conflicts", "locked",
  "noteSaving", "removing", "undoRecord", "error", "notice", "nativeFilter", "nativeRecords", "nativeLoading", "nativeProgress", "nativeError",
  "nativeTotalCount", "nativeOffset", "nativeLimit", "nativePageEnd",
];
function boundedInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

function validNativeProgress(value: unknown): boolean {
  return value === undefined || (object(value) && onlyKeys(value, ["completed", "total"]) &&
    boundedInteger(value.total, 1, Number.MAX_SAFE_INTEGER) && boundedInteger(value.completed, 0, value.total));
}

function readNativeRecords(value: unknown, hash: string): NativePdfAnnotation[] | undefined {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 50) return;
  const keys = new Set<string>();
  const records: NativePdfAnnotation[] = [];
  for (const input of value) {
    const record = originalRecord(input, hash);
    if (!record || keys.has(record.key)) return;
    records.push(record);
    keys.add(record.key);
  }
  return JSON.stringify(records).length <= 10 * 1024 * 1024 ? records : undefined;
}

function validNativeWindow(value: Record<string, unknown>, count: number): boolean {
  const total = value.nativeTotalCount ?? count;
  const offset = value.nativeOffset ?? 0;
  const limit = value.nativeLimit ?? 50;
  if (!boundedInteger(total, count, 50_000) || !boundedInteger(offset, 0, total - count) ||
    !boundedInteger(limit, Math.max(1, count), 50)) return false;
  return boundedInteger(value.nativePageEnd ?? offset + count, offset + count, Math.min(total, offset + limit));
}

function sidebarState(value: unknown): PdfSidebarState | null | undefined {
  if (value === null) return null;
  if (!object(value) || !onlyKeys(value, STATE_KEYS) || typeof value.pageUrl !== "string" || !/^urn:web-ink:pdf:[0-9a-f]{64}$/.test(value.pageUrl) ||
    typeof value.sessionId !== "string" || !UUID.test(value.sessionId) || !text(value.fileName, 512, false) ||
    !Array.isArray(value.records) || !Number.isSafeInteger(value.totalCount) || (value.totalCount as number) < value.records.length ||
    !object(value.drafts) || !object(value.conflicts) || typeof value.locked !== "boolean" || typeof value.removing !== "boolean" ||
    (value.noteSaving !== undefined && !identifier(value.noteSaving)) ||
    (value.error !== undefined && !text(value.error, 20_000)) || (value.notice !== undefined && !text(value.notice, 20_000)) ||
    (value.nativeError !== undefined && !text(value.nativeError, 20_000)) ||
    (value.nativeFilter !== undefined && !["all", "web-ink", "original"].includes(value.nativeFilter as string)) ||
    (value.nativeLoading !== undefined && typeof value.nativeLoading !== "boolean")) return;
  if (!validNativeProgress(value.nativeProgress)) return;
  const nativeRecords = readNativeRecords(value.nativeRecords, value.pageUrl.slice("urn:web-ink:pdf:".length));
  if (!nativeRecords || !validNativeWindow(value, nativeRecords.length)) return;
  const records: PdfAnnotation[] = [];
  const ids = new Set<string>();
  for (const input of value.records) {
    const record = pdfRecord(input, value.pageUrl);
    if (!record || ids.has(record.id)) return;
    records.push(record);
    ids.add(record.id);
  }
  const drafts: Record<string, PdfNoteDraft> = {};
  for (const [id, input] of Object.entries(value.drafts)) {
    const draft = identifier(id) ? noteDraft(input, value.pageUrl, id) : undefined;
    if (!draft) return;
    drafts[id] = draft;
  }
  for (const [id, conflict] of Object.entries(value.conflicts)) if (!identifier(id) || typeof conflict !== "boolean") return;
  const undoRecord = value.undoRecord === undefined ? undefined : pdfRecord(value.undoRecord, value.pageUrl);
  if (value.undoRecord !== undefined && !undoRecord) return;
  return { ...value, records, drafts, conflicts: { ...value.conflicts },
    ...(value.nativeRecords === undefined ? {} : { nativeRecords }), ...(undoRecord ? { undoRecord } : {}) } as PdfSidebarState;
}
function sidebarCommand(value: unknown, state: PdfSidebarState): PdfSidebarCommand | undefined {
  if (!object(value)) return;
  switch (value.type) {
    case "more":
      return onlyKeys(value, ["type"]) ? { type: "more" } : undefined;
    case "undo":
      return onlyKeys(value, ["type"]) && state.undoRecord ? { type: "undo" } : undefined;
    case "cancel-native":
      return onlyKeys(value, ["type"]) && state.nativeLoading ? { type: "cancel-native" } : undefined;
    case "more-native": {
      const end = state.nativePageEnd ?? state.nativeRecords?.length ?? 0;
      const total = state.nativeTotalCount ?? state.nativeRecords?.length ?? 0;
      return onlyKeys(value, ["type"]) && end < total ? { type: "more-native" } : undefined;
    }
    case "previous-native":
      return onlyKeys(value, ["type"]) && (state.nativeOffset ?? 0) > 0 ? { type: "previous-native" } : undefined;
    case "filter":
      return onlyKeys(value, ["type", "filter"]) && ["all", "web-ink", "original"].includes(value.filter as string)
        ? { type: "filter", filter: value.filter as "all" | "web-ink" | "original" } : undefined;
    case "focus-native":
      return onlyKeys(value, ["type", "key"]) && typeof value.key === "string" &&
        state.nativeRecords?.some((record) => record.key === value.key) ? { type: "focus-native", key: value.key } : undefined;
    default:
      return annotationCommand(value, state);
  }
}

function annotationCommand(value: Record<string, unknown>, state: PdfSidebarState): PdfSidebarCommand | undefined {
  if (!identifier(value.id)) return;
  const record = state.records.find((item) => item.id === value.id);
  if (value.type === "focus" || value.type === "save" || value.type === "remove")
    return record && onlyKeys(value, ["type", "id"]) ? { type: value.type, id: value.id } : undefined;
  if (value.type === "draft") return draftCommand(value, state, value.id, record);
}

function draftCommand(
  value: Record<string, unknown>, state: PdfSidebarState, id: string, record?: PdfAnnotation,
): PdfSidebarCommand | undefined {
  if (!onlyKeys(value, ["type", "id", "draft", "resolveConflict"]) ||
    (value.resolveConflict !== undefined && typeof value.resolveConflict !== "boolean")) return;
  const cachedDraft = Object.hasOwn(state.drafts, id) ? state.drafts[id] : undefined;
  if (!record && !cachedDraft) return;
  const resolve = value.resolveConflict === undefined ? {} : { resolveConflict: value.resolveConflict };
  if (value.draft === undefined) return { type: "draft", id, ...resolve };
  const draft = noteDraft(value.draft, state.pageUrl, id);
  if (!draft) return;
  // An existing stale draft keeps its original revision; resolving a conflict
  // must deliberately adopt the current reader-owned record instead.
  const base = JSON.stringify(draft.base);
  const recoveredBase = record && draft.base.revision < record.revision &&
    draft.base.kind === record.kind && draft.base.createdAt === record.createdAt &&
    JSON.stringify(draft.base.target) === JSON.stringify(record.target);
  if (base !== JSON.stringify(record) && (value.resolveConflict || (base !== JSON.stringify(cachedDraft?.base) && !recoveredBase))) return;
  return { type: "draft", id, draft, ...resolve };
}
function closePort(port: chrome.runtime.Port): void {
  try { port.disconnect(); } catch { /* The peer may already have disconnected. */ }
}

/** Ports own all lifetime and document scope; no annotation state enters storage. */
export function installPdfSidebarBroker() {
  const readers = new Map<number, Reader>();
  const sidebars = new Set<Sidebar>();
  const focusRequests = new Map<string, { reader: Reader; finish: (positioned: boolean) => void }>();
  async function focusPdfAnnotation(id: string, hash: string, resume = false): Promise<PdfFocusResult | null> {
    if (!identifier(id)) return null;
    const pageUrl = `urn:web-ink:pdf:${hash}`;
    const entry = [...readers].find(([, reader]) => reader.state?.pageUrl === pageUrl);
    if (!entry) return null;
    const [idOfTab, reader] = entry;
    if (resume) return { tabId: idOfTab, positioned: true };
    const current = reader.state;
    if (!current || current.locked) return { tabId: idOfTab, positioned: false };
    return new Promise(resolve => {
      const token = crypto.randomUUID();
      const finish = (positioned: boolean) => {
        clearTimeout(timer);
        focusRequests.delete(token);
        resolve({ tabId: idOfTab, positioned });
      };
      const timer = setTimeout(() => finish(false), 1800);
      focusRequests.set(token, { reader, finish });
      sendReader(idOfTab, reader, { type: "focus-annotation", token, id, pageUrl, sessionId: current.sessionId });
    });
  }
  const watchers = (id: number) => [...sidebars].filter((sidebar) => sidebar.tabId === id);
  function forgetReader(id: number, reader: Reader): void {
    if (readers.get(id) !== reader) return;
    readers.delete(id);
    for (const pending of focusRequests.values()) if (pending.reader === reader) pending.finish(false);
    for (const sidebar of watchers(id)) sendSidebar(sidebar, { type: "unavailable" });
  }
  function forgetSidebar(sidebar: Sidebar): void {
    if (!sidebars.delete(sidebar) || sidebar.tabId === undefined || watchers(sidebar.tabId).length) return;
    const reader = readers.get(sidebar.tabId);
    if (reader) sendReader(sidebar.tabId, reader, { type: "attached", attached: false });
  }
  function sendSidebar(sidebar: Sidebar, message: PdfSidebarUpdate): void {
    try { sidebar.port.postMessage(message); } catch { forgetSidebar(sidebar); closePort(sidebar.port); }
  }
  function sendReader(id: number, reader: Reader, message: PdfReaderRequest): void {
    try { reader.port.postMessage(message); } catch { forgetReader(id, reader); closePort(reader.port); }
  }
  function snapshot(sidebar: Sidebar): void {
    const reader = sidebar.tabId === undefined ? undefined : readers.get(sidebar.tabId);
    sendSidebar(sidebar, reader?.state === undefined ? { type: "unavailable" } : { type: "state", state: reader.state });
  }

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name === "web-ink-pdf-reader") {
      const sender = port.sender;
      if (!ownPage(sender, "pdf.html") || !tabId(sender?.tab?.id) || sender?.frameId !== 0 || !text(sender.documentId, 128, false)) {
        closePort(port);
        return;
      }
      const id = sender.tab!.id!;
      const reader: Reader = { port };
      const previous = readers.get(id);
      // Replace before closing: a queued old disconnect cannot remove this reader.
      readers.set(id, reader);
      port.onMessage.addListener((message: unknown) => {
        if (readers.get(id) !== reader || !object(message)) return;
        if (message.type === "focus-result" && typeof message.token === "string" &&
          typeof message.positioned === "boolean" && onlyKeys(message, ["type", "token", "positioned"])) {
          const pending = focusRequests.get(message.token);
          if (pending?.reader === reader) pending.finish(message.positioned);
          return;
        }
        if (message.type === "drafts" && reader.state) {
          const update = readDraftChanges(message, reader.state);
          if (!update) return;
          reader.state = applyPdfSidebarDrafts(reader.state, update.changes);
          for (const sidebar of watchers(id)) sendSidebar(sidebar, update);
          return;
        }
        if (message.type !== "state" ||
          !onlyKeys(message, ["type", "state", "ack"]) || (message.ack !== undefined && !text(message.ack, 128, false))) return;
        const state = sidebarState(message.state);
        if (state === undefined) return;
        const newlyReady = state && state.sessionId !== reader.state?.sessionId;
        reader.state = state;
        if (newlyReady) void chrome.runtime.sendMessage({ type: "pdf.reader.changed", tabId: id }).catch(() => undefined);
        const update: PdfSidebarUpdate = { type: "state", state, ...(message.ack === undefined ? {} : { ack: message.ack }) };
        for (const sidebar of watchers(id)) sendSidebar(sidebar, update);
      });
      port.onDisconnect.addListener(() => { void chrome.runtime.lastError; forgetReader(id, reader); });
      if (previous) {
        closePort(previous.port);
        for (const sidebar of watchers(id)) sendSidebar(sidebar, { type: "unavailable" });
      }
      sendReader(id, reader, { type: "attached", attached: watchers(id).length > 0 });
      return;
    }
    if (port.name !== "web-ink-pdf-sidebar") return;
    if (!ownPage(port.sender, "sidepanel.html")) { closePort(port); return; }
    const sidebar: Sidebar = { port };
    sidebars.add(sidebar);
    port.onDisconnect.addListener(() => { void chrome.runtime.lastError; forgetSidebar(sidebar); });
    port.onMessage.addListener((message: unknown) => {
      if (!sidebars.has(sidebar) || !object(message)) return;
      if (message.type === "watch") {
        if (!onlyKeys(message, ["type", "tabId"]) || (message.tabId !== undefined && !tabId(message.tabId))) return;
        const previous = sidebar.tabId;
        sidebar.tabId = message.tabId as number | undefined;
        if (previous !== sidebar.tabId) {
          const oldReader = previous === undefined ? undefined : readers.get(previous);
          if (oldReader && !watchers(previous!).length) sendReader(previous!, oldReader, { type: "attached", attached: false });
          const reader = sidebar.tabId === undefined ? undefined : readers.get(sidebar.tabId);
          if (reader && watchers(sidebar.tabId!).length === 1) sendReader(sidebar.tabId!, reader, { type: "attached", attached: true });
        }
        snapshot(sidebar);
        return;
      }
      if (message.type !== "command" || !onlyKeys(message, ["type", "commandId", "pageUrl", "sessionId", "command"]) ||
        !text(message.commandId, 128, false) || typeof message.pageUrl !== "string" || typeof message.sessionId !== "string") return;
      const reader = sidebar.tabId === undefined ? undefined : readers.get(sidebar.tabId);
      if (!reader?.state) { snapshot(sidebar); return; }
      const current = reader.state;
      const sameScope = message.pageUrl === current.pageUrl && message.sessionId === current.sessionId;
      const command = sameScope ? sidebarCommand(message.command, current) : undefined;
      if (!command) {
        // Reconcile pending UI even if its record or document changed before delivery.
        sendSidebar(sidebar, { type: "state", state: current, ack: message.commandId });
        return;
      }
      const request: PdfSidebarCommandMessage = {
        type: "command", commandId: message.commandId, pageUrl: message.pageUrl, sessionId: message.sessionId, command,
      };
      sendReader(sidebar.tabId!, reader, request);
    });
  });
  return { focusPdfAnnotation };
}
