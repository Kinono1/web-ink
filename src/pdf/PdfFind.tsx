import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../ui/shared/Icon";
import { PdfTextSearchIndex, type PdfSearchMatch, type PdfSearchProgress, type PdfSearchResult } from "./search";
import type { Language } from "../core/model";
import type { OpenDocument } from "../core/pdf-types";

export function PdfFind({ opened, language, blocked, onMatch, onNavigate, requestedSearch, readIntent }: {
  opened: OpenDocument;
  language: Language;
  blocked: boolean;
  onMatch: (match: PdfSearchMatch | undefined) => void;
  onNavigate: (pageNumber: number) => void;
  requestedSearch?: { id: number; text: string };
  readIntent?: () => number;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<PdfSearchResult>();
  const [partial, setPartial] = useState<PdfSearchMatch[]>([]);
  const [progress, setProgress] = useState<PdfSearchProgress>();
  const [selected, setSelected] = useState(0);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null), trigger = useRef<HTMLButtonElement>(null);
  const focusInput = useRef(false);
  const handledSearch = useRef<number | undefined>(undefined);
  const callbacks = useRef({ onMatch, onNavigate, blocked, readIntent });
  callbacks.current = { onMatch, onNavigate, blocked, readIntent };
  const search = useRef<{
    query: string; index: PdfTextSearchIndex; intent?: number; attempted: boolean; finished: boolean;
  } | undefined>(undefined);
  const index = useMemo(() => new PdfTextSearchIndex(opened.document), [opened]);
  const zh = language === "zh-CN";
  const t = (cn: string, en: string) => zh ? cn : en;
  useEffect(() => () => index.dispose(), [index]);
  useEffect(() => {
    if (!requestedSearch || blocked || handledSearch.current === requestedSearch.id) return;
    handledSearch.current = requestedSearch.id;
    setOpen(true);
    setQuery(requestedSearch.text);
  }, [requestedSearch, blocked]);
  useLayoutEffect(() => {
    if (!open || !focusInput.current) return;
    focusInput.current = false;
    input.current?.focus();
    input.current?.select();
  }, [open]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (blocked || event.isComposing) return;
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        event.stopPropagation();
        if (open) {
          input.current?.focus();
          input.current?.select();
        } else {
          focusInput.current = true;
          setOpen(true);
        }
      } else if (open && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("keydown", shortcut, true);
    return () => document.removeEventListener("keydown", shortcut, true);
  }, [open, blocked]);
  useEffect(() => {
    const term = query.trim();
    const previous = search.current;
    if (!open || !term || !previous || previous.query !== term || previous.index !== index) {
      search.current = open && term
        ? { query: term, index, intent: callbacks.current.readIntent?.(), attempted: false, finished: false }
        : undefined;
      setResult(undefined);
      setPartial([]);
      setProgress(undefined);
      setSelected(0);
      setError(false);
      callbacks.current.onMatch(undefined);
    }
    const current = search.current;
    if (!current || current.finished || blocked) {
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    setPartial([]);
    const accepts = () => !controller.signal.aborted && !callbacks.current.blocked && search.current === current;
    const focusFirst = (first: PdfSearchMatch | undefined) => {
      if (!first || current.attempted) return;
      current.attempted = true;
      if (current.intent !== callbacks.current.readIntent?.()) return;
      callbacks.current.onMatch(first);
      callbacks.current.onNavigate(first.pageNumber);
    };
    const timer = setTimeout(() => {
      void index.search(term, { signal: controller.signal, onProgress: setProgress, onMatches(matches) {
        if (!accepts()) return;
        setPartial(items => [...items, ...matches]);
        focusFirst(matches[0]);
      } }).then((found) => {
        if (!accepts()) return;
        current.finished = true;
        setResult(found);
        setPartial([]);
        setSearching(false);
        focusFirst(found.matches[0]);
      }).catch(() => {
        if (accepts()) { setSearching(false); setError(true); }
      });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [index, open, query, blocked]);
  const matches = result?.matches ?? partial;
  function move(delta: number) {
    if (blocked || !matches.length) return;
    const next = (selected + delta + matches.length) % matches.length;
    setSelected(next);
    callbacks.current.onMatch(matches[next]);
    callbacks.current.onNavigate(matches[next]!.pageNumber);
  }
  return <div className="pdf-find-tool">
    <button className="quiet icon-button" ref={trigger} aria-label={t("搜索 PDF", "Search PDF")} title={t("搜索 PDF（⌘/Ctrl+F）", "Search PDF (⌘/Ctrl+F)")}
      aria-expanded={open} disabled={blocked} onClick={() => { focusInput.current = !open; setOpen(!open); }}><Icon name="search" /></button>
    {open && <section className="pdf-find" role="search" aria-label={t("PDF 文内搜索", "Find in PDF")}>
      <input ref={input} aria-label={t("搜索 PDF 文字", "Search PDF text")} value={query} maxLength={200}
        placeholder={t("搜索这份 PDF", "Search this PDF")} onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); move(event.shiftKey ? -1 : 1); } }} />
      <div className="pdf-find-actions">
        <span className="pdf-find-count" role="status">{searching ? t(`正在搜索 ${progress?.scannedPages ?? 0}/${opened.document.numPages} 页…`, `Searching ${progress?.scannedPages ?? 0}/${opened.document.numPages} pages…`) +
          (matches.length ? ` ${selected + 1} / ${matches.length}+` : "")
          : result ? `${result.matches.length ? selected + 1 : 0} / ${result.limited ? "10,000+" : result.total}` : t("输入关键词", "Enter a search term")}</span>
        <button className="quiet icon-button pdf-previous" aria-label={t("上一处", "Previous match")} disabled={blocked || !matches.length} onClick={() => move(-1)}><Icon name="chevron" /></button>
        <button className="quiet icon-button" aria-label={t("下一处", "Next match")} disabled={blocked || !matches.length} onClick={() => move(1)}><Icon name="chevron" /></button>
        <button className="quiet icon-button" aria-label={t("关闭搜索", "Close search")} onClick={() => { setOpen(false); trigger.current?.focus(); }}><Icon name="close" /></button>
      </div>
      {result?.failedPages ? <p role="status">{t(`${result.failedPages} 页无法提取文字，搜索结果可能不完整。`, `Text could not be read on ${result.failedPages} pages. Results may be incomplete.`)}</p>
        : result && !result.textPages && <p role="status">{t("这份 PDF 没有可搜索文字，仍可使用区域标注。", "This PDF has no searchable text. Area annotations are available.")}</p>}
      {result?.limited && <p>{t("可浏览前 10,000 处结果，请输入更具体的关键词。", "The first 10,000 matches are available. Refine the search for fewer results.")}</p>}
      {error && <p role="alert">{t("搜索暂时失败，请修改关键词后重试。", "Search failed. Change the query to try again.")}</p>}
    </section>}
  </div>;
}
