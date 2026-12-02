import { useMemo, useRef, useEffect, useLayoutEffect, useState } from "react";
import { rebaseDraft } from "../../core/annotation-edit";
import { request, releaseChromeListener } from "../../core/client";
import type { Annotation, Language } from "../../core/model";
import { COPY } from "../management/copy";
import { tagText, parseTags, matchesQuery } from "../management/helpers";
import type { Draft, FilterKind, Mode, NoticeMessage } from "../management/types";
import { useAnnotationQuery } from "../shared/useAnnotationQuery";

export function useAnnotationSync({ mode, pageUrl, documentVersion, language, setError, setNotice }: {
  mode: Mode;
  pageUrl?: string;
  documentVersion?: number;
  language: Language;
  setError: (message: string) => void;
  setNotice: (message: string) => void;
}) {
  const t = COPY[language];
  const [query, setQuery] = useState("");
  const [libraryDocument, setLibraryDocument] = useState(() => {
    const hash = new URLSearchParams(location.search).get("document");
    return mode === "library" && hash && /^[a-f0-9]{64}$/.test(hash) ? `urn:web-ink:pdf:${hash}` : undefined;
  });
  const [previousVersion, setPreviousVersion] = useState(Boolean(libraryDocument));
  const [kind, setKind] = useState<FilterKind>("all");
  const [color, setColor] = useState("");
  const [tag, setTag] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [editor, setEditor] = useState<{
    drafts: Record<string, Draft>;
    editing?: string;
    conflicts: Record<string, true>;
    deleted: Record<string, true>;
  }>({ drafts: {}, conflicts: {}, deleted: {} });
  const { drafts, editing, conflicts, deleted } = editor;
  const writes = useRef(new Set<string>());
  const [saving, setSaving] = useState<ReadonlySet<string>>(() => new Set());
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const latestRead = useRef<{ id: string } | undefined>(undefined);
  useLayoutEffect(() => {
    latestRead.current = undefined;
    return () => { latestRead.current = undefined; };
  }, [editing, selectedId, mode, pageUrl, documentVersion, libraryDocument]);
  const scopedPage = mode === "library" ? libraryDocument : pageUrl;
  const { records, setRecords, nextCursor, loading, loadRecords, key } =
    useAnnotationQuery(
      { mode, pageUrl: scopedPage, documentVersion: mode === "sidepanel" ? documentVersion : undefined, kind, color, tag, query },
      setError,
      (items) =>
        setSelectedId((current) =>
          current && (items.some((item) => item.id === current) ||
            (editorRef.current.editing === current && Boolean(editorRef.current.drafts[current]) &&
              (!scopedPage || editorRef.current.drafts[current]!.base.pageUrl === scopedPage)))
            ? current
            : undefined,
        ),
    );

  const activeFilter = useRef({ mode, pageUrl: scopedPage, kind, color, tag, query });
  activeFilter.current = { mode, pageUrl: scopedPage, kind, color, tag, query };
  const loadedCount = useRef(records.length);
  loadedCount.current = records.length;
  const scope = useRef(key);
  scope.current = key;
  useEffect(() => {
    const listener = (message: NoticeMessage) => {
      if (message.type !== "annotations.changed") return;
      if (message.deletedId) {
        if (latestRead.current?.id === message.deletedId) {
          latestRead.current = undefined;
          setError(language === "zh-CN" ? "标注已被删除。" : "The annotation was deleted.");
        }
        const deletedId = message.deletedId;
        setRecords((current) => current.filter((record) => record.id !== deletedId));
        setEditor((current) => current.drafts[deletedId]
          ? { ...current, deleted: { ...current.deleted, [deletedId]: true } }
          : current);
        return;
      }
      if (message.annotation) {
        if (latestRead.current?.id === message.annotation.id)
          latestRead.current = undefined;
        const { mode, pageUrl, kind, color, tag, query } = activeFilter.current;
        const active = {
          pageUrl,
          kind,
          color,
          tag,
          text: query,
        };
        if ((mode === "sidepanel" && !pageUrl) || !matchesQuery(message.annotation, active)) {
          setRecords((current) =>
            current.filter((record) => record.id !== message.annotation!.id),
          );
          return;
        }
        const updated = message.annotation;
        if (loadedCount.current > 50) {
          setRecords((current) => {
            const previous = current.find(item => item.id === updated.id);
            if (previous && previous.revision >= updated.revision) return current;
            const last = current.at(-1);
            if (!previous && last && indexedDB.cmp([updated.updatedAt, updated.id], [last.updatedAt, last.id]) < 0) return current;
            return [...current.filter(item => item.id !== updated.id), updated]
              .sort((a, b) => indexedDB.cmp([b.updatedAt, b.id], [a.updatedAt, a.id]));
          });
        } else void loadRecords();
        return;
      }
      // Bulk changes can replace the record without naming its ID.
      latestRead.current = undefined;
      void loadRecords();
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => {
      releaseChromeListener(() => chrome.runtime.onMessage.removeListener(listener));
    };
  }, [loadRecords, setRecords, language, setError]);
  return useMemo(() => {
    const startEdit = (record: Annotation) => {
      setEditor((current) => ({
        ...current,
        editing: record.id,
        drafts: {
          ...current.drafts,
          [record.id]: current.drafts[record.id] ?? {
            note: record.note, tags: tagText(record.tags), color: record.color, base: record,
          },
        },
      }));
    };
    const setEditing = (id?: string) => setEditor((current) => {
      if (id) return { ...current, editing: id };
      if (!current.editing || writes.current.has(current.editing)) return current;
      const { [current.editing]: _draft, ...drafts } = current.drafts;
      const { [current.editing]: _conflict, ...conflicts } = current.conflicts;
      const { [current.editing]: _deleted, ...deleted } = current.deleted;
      return { drafts, conflicts, deleted };
    });
    const updateDraft = (id: string, patch: Pick<Partial<Draft>, "note" | "tags" | "color">) =>
      setEditor((current) => {
        const draft = current.drafts[id];
        return draft ? { ...current, drafts: { ...current.drafts, [id]: { ...draft, ...patch } } } : current;
      });
    const saveRecord = async (id: string) => {
      const draft = editorRef.current.drafts[id];
      if (!draft || editorRef.current.deleted[id] || writes.current.has(id) || scope.current !== key ||
        (scopedPage && draft.base.pageUrl !== scopedPage) || (mode === "sidepanel" && !scopedPage)) return;
      writes.current.add(id);
      setSaving(new Set(writes.current));
      try {
        const candidate: Annotation = {
          ...draft.base,
          note: draft.note,
          tags: draft.tags === tagText(draft.base.tags) ? draft.base.tags : parseTags(draft.tags),
          color: draft.color,
          updatedAt: new Date().toISOString(),
        };
        const saved = await request<Annotation>({
          type: "annotations.put",
          annotation: candidate,
          expectedRevision: draft.base.revision,
        });
        setRecords((current) => current.map((item) =>
          item.id === saved.id && item.revision <= saved.revision ? saved : item), key);
        setEditor((current) => {
          const live = current.drafts[id];
          if (!live || current.deleted[id] || live.base.revision > saved.revision) return current;
          const { [id]: _conflict, ...conflicts } = current.conflicts;
          if (live === draft) {
            const { [id]: _draft, ...drafts } = current.drafts;
            return { ...current, drafts, conflicts, editing: current.editing === id ? undefined : current.editing };
          }
          // A later keystroke belongs to the next save, using the committed revision.
          return { ...current, conflicts, drafts: { ...current.drafts, [id]: { ...live, base: saved } } };
        });
        if (scope.current === key) setNotice(t.updated);
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);
        if (/changed in another tab|CONFLICT/i.test(message)) {
          setEditor((current) => current.drafts[id]
            ? { ...current, conflicts: { ...current.conflicts, [id]: true } }
            : current);
          if (scope.current === key) {
            setError(t.conflict);
            void loadRecords();
          }
        } else if (scope.current === key) setError(message);
      } finally {
        writes.current.delete(id);
        setSaving(new Set(writes.current));
      }
    };
    const loadLatest = async (id: string) => {
      const draft = editorRef.current.drafts[id];
      if (!draft || editorRef.current.deleted[id] || writes.current.has(id) || scope.current !== key) return;
      const read = { id };
      latestRead.current = read;
      try {
        const record = await request<Annotation | null>({
          type: "annotations.get",
          id,
        });
        if (latestRead.current !== read) return;
        if (!record)
          throw new Error(
            language === "zh-CN"
              ? "标注已被删除。"
              : "The annotation was deleted.",
          );
        setRecords((current) =>
          current.map((item) => (item.id === id ? record : item)),
        );
        setEditor((current) => {
          const live = current.drafts[id];
          if (!live || current.deleted[id]) return current;
          const { [id]: _conflict, ...conflicts } = current.conflicts;
          return { ...current, conflicts, drafts: { ...current.drafts, [id]: rebaseDraft(live, record) } };
        });
      } catch (cause) {
        if (latestRead.current === read)
          setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        if (latestRead.current === read) latestRead.current = undefined;
      }
    };
    const removeRecord = async (record: Annotation): Promise<boolean> => {
      if (scope.current !== key || (scopedPage && record.pageUrl !== scopedPage) ||
        (mode === "sidepanel" && !scopedPage)) return false;
      try {
        await request<{ id: string; deleted: true }>({
          type: "annotations.delete",
          id: record.id,
          expectedRevision: record.revision,
        });
        setRecords((current) => current.filter((item) => item.id !== record.id), key);
        if (scope.current === key) setSelectedId((current) => current === record.id ? undefined : current);
        return true;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        return false;
      }
    };
    const selectionSaved = (annotation: Annotation, startEditing: boolean) => {
      setRecords((current) => current.some((record) => record.id === annotation.id)
        ? current.map((record) => record.id === annotation.id ? annotation : record)
        : [annotation, ...current]);
      setSelectedId(annotation.id);
      if (startEditing) startEdit(annotation);
      void loadRecords();
    };
    const filterCount = Number(kind !== "all") + Number(Boolean(color)) + Number(Boolean(tag));
    const selectDocument = (page?: string) => {
      setLibraryDocument(page);
      setPreviousVersion(false);
      setSelectedId(undefined);
      const url = new URL(location.href);
      url.searchParams.delete("document");
      history.replaceState(null, "", url.href);
    };
    return {
      records, nextCursor, loading, loadRecords,
      query, setQuery, kind, setKind, color, setColor, tag, setTag,
      filterOpen, setFilterOpen, filterCount, libraryDocument, previousVersion, selectDocument, showAllDocuments: () => selectDocument(),
      selectedId, setSelectedId, editing, setEditing, drafts, conflicts, deleted, scopedPage, saving,
      activeDraft: editing && drafts[editing] && (scopedPage ? drafts[editing].base.pageUrl === scopedPage : mode === "library")
        ? drafts[editing] : undefined,
      startEdit, updateDraft, saveRecord, loadLatest, removeRecord, selectionSaved,
    };
  }, [records, nextCursor, loading, loadRecords, query, kind, color, tag, filterOpen, libraryDocument, previousVersion,
    selectedId, editing, drafts, conflicts, deleted, saving, mode, scopedPage, key, language, setError, setNotice, setRecords]);
}
