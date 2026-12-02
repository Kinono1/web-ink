import { useCallback, useLayoutEffect, useRef, useState, type SetStateAction } from "react";
import { request } from "../../core/client";
import type {
  Annotation,
  AnnotationPage,
  AnnotationQuery,
} from "../../core/model";

type QueryOptions = {
  mode: "library" | "sidepanel";
  pageUrl?: string;
  documentVersion?: number;
  kind: Annotation["kind"] | "all";
  color: string;
  tag: string;
  query: string;
};
type QueryPage = {
  key: string;
  records: Annotation[];
  nextCursor?: AnnotationPage["nextCursor"];
};

const noRecords: Annotation[] = [];

/** One owner for query lifetime. Debouncing delays the next read, never cancellation. */
export function useAnnotationQuery(
  options: QueryOptions,
  onError: (message: string) => void,
  onFirstPage: (items: Annotation[]) => void,
) {
  const [page, setPage] = useState<QueryPage>();
  const [loading, setLoading] = useState(false);
  const active = useRef<string | undefined>(undefined);
  const latest = useRef(options);
  latest.current = options;
  const callbacks = useRef({ onError, onFirstPage });
  callbacks.current = { onError, onFirstPage };
  const key = JSON.stringify(options);
  const currentKey = useRef(key);
  currentKey.current = key;
  const currentPage = page?.key === key ? page : undefined;
  const pageRef = useRef(currentPage);
  pageRef.current = currentPage;
  const setRecords = useCallback((update: SetStateAction<Annotation[]>, scope = currentKey.current) => {
    if (currentKey.current !== scope) return;
    setPage((previous) => {
      if (currentKey.current !== scope) return previous;
      const current = previous?.key === scope ? previous : undefined;
      const records = typeof update === "function" ? update(current?.records ?? noRecords) : update;
      return records === current?.records ? previous : { key: scope, records, nextCursor: current?.nextCursor };
    });
  }, []);
  const cancel = useCallback(() => {
    const id = active.current;
    active.current = undefined;
    if (id)
      void request({ type: "annotations.query.cancel", requestId: id }).catch(
        () => undefined,
      );
  }, []);
  const loadRecords = useCallback(
    async (append = false, cursor?: AnnotationPage["nextCursor"]) => {
      if (append && (!cursor || cursor !== pageRef.current?.nextCursor)) return;
      cancel();
      const value = latest.current,
        requestKey = currentKey.current;
      if (value.mode === "sidepanel" && !value.pageUrl) {
        setLoading(false);
        return;
      }
      const requestId = crypto.randomUUID();
      active.current = requestId;
      setLoading(true);
      const query: AnnotationQuery = {
        ...(value.pageUrl ? { pageUrl: value.pageUrl } : {}),
        ...(value.kind === "all" ? {} : { kind: value.kind }),
        ...(value.color ? { color: value.color } : {}),
        ...(value.tag ? { tag: value.tag } : {}),
        ...(value.query.trim() ? { text: value.query.trim() } : {}),
        ...(cursor ? { cursor } : {}),
        limit: 50,
        requestId,
      };
      try {
        const page = await request<AnnotationPage>({
          type: "annotations.query",
          query,
        });
        if (
          active.current !== requestId ||
          currentKey.current !== requestKey ||
          page.cancelled
        )
          return;
        setPage((previous) => {
          if (!append || previous?.key !== requestKey) {
            return { key: requestKey, records: page.items, nextCursor: page.nextCursor };
          }
          const loadedIds = new Set(previous.records.map(record => record.id));
          return {
            key: requestKey,
            records: [...previous.records, ...page.items.filter(item => !loadedIds.has(item.id))],
            nextCursor: page.nextCursor,
          };
        });
        if (!append) callbacks.current.onFirstPage(page.items);
      } catch (cause) {
        if (active.current === requestId && currentKey.current === requestKey)
          callbacks.current.onError(
            cause instanceof Error ? cause.message : String(cause),
          );
      } finally {
        if (active.current === requestId) {
          active.current = undefined;
          setLoading(false);
        }
      }
    },
    [cancel],
  );
  useLayoutEffect(() => {
    cancel();
    setLoading(true);
    const timer = options.query.trim()
      ? setTimeout(() => { void loadRecords(); }, 180)
      : undefined;
    if (timer === undefined) void loadRecords();
    return () => {
      clearTimeout(timer);
      cancel();
    };
  }, [key, cancel, loadRecords]);
  return { records: currentPage?.records ?? noRecords, setRecords, nextCursor: currentPage?.nextCursor, loading, loadRecords, cancel, key };
}
