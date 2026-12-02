import { connectPdfSidebar } from "../sidebar-connection";
import type { PdfSidebarDraftMessage, PdfSidebarState } from "../../core/sidebar";
import { errorText } from "../../core/pdf-types";
import { useEffect, useMemo, useRef } from "react";
import type { ReaderActionsRef } from "./contracts";
import type {
  DocumentSessionState,
  AnnotationState,
  NativeNotesState,
  ReaderUIState,
  SidebarState,
  LeaveGuardState,
  NotificationState,
  ReaderDerivedState,
} from "./reader-state";

type Inputs =
  Pick<DocumentSessionState, "busy" | "opened"> &
  Pick<AnnotationState,
    "annotationWrites" | "draftsRef" | "noteConflicts" | "noteDrafts" | "noteSaving" | "notesLimit"
    | "records" | "recordsRef" | "removing" | "setNoteConflicts" | "setNotesLimit"
    | "sortedNotes" | "undoRecord" | "unsavedRef"
  > &
  Pick<NativeNotesState,
    "nativeFilter" | "nativeLimit" | "nativeLoading" | "nativeOffset" | "nativeProgress"
    | "nativeRecords" | "nativeWindow"
  > &
  Pick<ReaderUIState, "sourceOpen"> &
  Pick<SidebarState,
    "readerTab" | "readerWindow" | "setFallbackNotes" | "setSidebarAck" | "setSidebarAttached"
    | "sidebarAck" | "sidebarAttachedRef" | "sidebarClient" | "sidebarHandler" | "sidebarView"
  > &
  Pick<LeaveGuardState, "pendingLeave"> &
  Pick<NotificationState, "error" | "notice" | "setError"> &
  Pick<ReaderDerivedState, "key" | "locked" | "originalError" | "sidebarSession">;

function draftDelta(previous: PdfSidebarState, next: PdfSidebarState): PdfSidebarDraftMessage | undefined {
  if (previous.records.length !== next.records.length ||
    previous.records.some((record, index) => next.records[index] !== record)) return;
  for (const key of Object.keys(next) as (keyof PdfSidebarState)[]) {
    if (key !== "records" && key !== "drafts" && key !== "conflicts" && previous[key] !== next[key]) return;
  }
  const ids = new Set([...Object.keys(previous.drafts), ...Object.keys(next.drafts),
    ...Object.keys(previous.conflicts), ...Object.keys(next.conflicts)]);
  const changes = [...ids].filter(id => previous.drafts[id] !== next.drafts[id] ||
    previous.conflicts[id] !== next.conflicts[id])
    .map(id => ({ id, draft: next.drafts[id], conflict: next.conflicts[id] }));
  return changes.length <= 50 ? { type: "drafts", pageUrl: next.pageUrl, sessionId: next.sessionId, changes } : undefined;
}

export function useSidebarSync(state: Inputs, actions:
  ReaderActionsRef< "cancelNativeScan" | "filterAnnotations" | "focusAnnotation" | "focusOriginalNote" | "nextOriginalPage" | "previousOriginalPage" | "remove" | "restoreRemoved" | "saveNote" | "updateDraft" >,
  ) {
  const { annotationWrites, busy, draftsRef, error, key, locked, nativeFilter, nativeLimit, nativeLoading, nativeOffset, nativeProgress,
    nativeRecords, nativeWindow, noteConflicts, noteDrafts, noteSaving, notesLimit, notice, opened, originalError, pendingLeave,
    readerTab, readerWindow, records, recordsRef, removing, setError, setFallbackNotes, setNoteConflicts, setNotesLimit,
      setSidebarAck, setSidebarAttached, sidebarAck, sidebarAttachedRef, sidebarClient, sidebarHandler, sidebarSession, sidebarView,
    sortedNotes, sourceOpen, undoRecord, unsavedRef, } = state;
  const lastSent = useRef<PdfSidebarState | null | undefined>(undefined);
  useEffect(() => {
    void chrome.tabs?.getCurrent?.()
      .then((tab) => { readerTab.current = tab?.id; readerWindow.current = tab?.windowId; })
      .catch((cause) => setError(errorText(cause)));
    if (!chrome.runtime.connect) return;
    const client = connectPdfSidebar("web-ink-pdf-reader", (message) => {
      if (message.type === "attached") {
        sidebarAttachedRef.current = message.attached;
        setSidebarAttached(message.attached);
        if (message.attached) setFallbackNotes(false);
      } else if (message.type === "command" || message.type === "focus-annotation") sidebarHandler.current(message);
      else if (message.type === "unavailable") {
        lastSent.current = undefined;
        sidebarAttachedRef.current = false;
        setSidebarAttached(false);
      }
    }, () => {
      lastSent.current = sidebarView.current;
      client.send({ type: "state", state: sidebarView.current });
    });
    sidebarClient.current = client;
    return () => { sidebarClient.current = undefined; client.dispose(); };
  }, []);
  const notesWindow = useMemo(() => sortedNotes.slice(0, notesLimit), [sortedNotes, notesLimit]);
  const visibleIds = useMemo(() => new Set(notesWindow.map(record => record.id)), [notesWindow]);
  const overflow = Object.keys(noteDrafts).some(id => !visibleIds.has(id));
  const sidebarState: PdfSidebarState | null = opened && key && !busy ? {
    sessionId: sidebarSession, pageUrl: key, fileName: opened.fileName,
    totalCount: records.length,
    records: overflow ? sortedNotes.filter((record, index) => index < notesLimit || noteDrafts[record.id]) : notesWindow,
    drafts: noteDrafts, conflicts: noteConflicts,
    locked: locked || !!pendingLeave || sourceOpen,
    noteSaving, removing, undoRecord, error, notice,
    nativeFilter, nativeRecords: nativeWindow.records, nativeLoading, nativeProgress, nativeError: originalError,
    nativeTotalCount: nativeRecords.length, nativeOffset, nativeLimit, nativePageEnd: nativeWindow.end,
  } : null;
  sidebarView.current = sidebarState;
  useEffect(() => {
    const previous = lastSent.current;
    const delta = sidebarAttachedRef.current && previous && sidebarState ? draftDelta(previous, sidebarState) : undefined;
    lastSent.current = sidebarState;
    sidebarClient.current?.send(delta ? { ...delta, ack: sidebarAck } : { type: "state", state: sidebarState, ack: sidebarAck });
  }, [opened, key, busy, records, notesLimit, noteDrafts, noteConflicts, locked, pendingLeave, sourceOpen, noteSaving, removing, undoRecord, error, notice, sidebarAck, sidebarSession,
    nativeFilter, nativeRecords, nativeLoading, nativeProgress, originalError, nativeOffset, nativeWindow]);
  sidebarHandler.current = (message) => {
    if (message.type === "focus-annotation") {
      const record = message.pageUrl === key && message.sessionId === sidebarSession && !locked && !pendingLeave && !sourceOpen
        ? recordsRef.current.find(item => item.id === message.id) : undefined;
      void (record ? actions.current.focusAnnotation(record) : Promise.resolve(false))
        .catch(() => false)
        .then(positioned => sidebarClient.current?.send({ type: "focus-result", token: message.token, positioned }));
      return;
    }
    if (message.type !== "command" || message.pageUrl !== key || message.sessionId !== sidebarSession) return;
    const { command, commandId } = message;
    const handle = async () => {
      if (command.type === "cancel-native") { actions.current.cancelNativeScan(); return; }
      if (command.type === "filter") { actions.current.filterAnnotations(command.filter); return; }
      if (command.type === "more-native") { actions.current.nextOriginalPage(); return; }
      if (command.type === "previous-native") { actions.current.previousOriginalPage(); return; }
      if (locked || pendingLeave || sourceOpen || annotationWrites.current.size || unsavedRef.current) return;
      const record = "id" in command ? recordsRef.current.find((record) => record.id === command.id) : undefined;
      switch (command.type) {
        case "focus-native": {
          const original = nativeWindow.records.find((record) => record.key === command.key);
          if (original) await actions.current.focusOriginalNote(original);
          break;
        }
        case "focus": if (record) await actions.current.focusAnnotation(record); break;
        case "draft":
          if (record || draftsRef.current[command.id]) {
            actions.current.updateDraft(command.id, command.draft, command.resolveConflict);
            if (record && command.draft && command.draft.base.revision !== record.revision)
              setNoteConflicts((old) => ({ ...old, [command.id]: true }));
          }
          break;
        case "save": {
          const draft = draftsRef.current[command.id];
          if (draft && !noteConflicts[command.id]) await actions.current.saveNote(command.id, draft);
          break;
        }
        case "remove": if (record) await actions.current.remove(record); break;
        case "undo": await actions.current.restoreRemoved(); break;
        case "more": setNotesLimit((limit) => limit + 50); break;
      }
    };
    void handle().catch(() => undefined).finally(() => setSidebarAck(commandId));
  };
}
