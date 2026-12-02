import { useEffect, useMemo, useRef, useState } from "react";
import { request, releaseChromeListener } from "../../core/client";
import type { Annotation, Language, LibraryDocument, LibraryDocumentPage } from "../../core/model";
import { sourceName, shortDate } from "../management/helpers";
import type { NoticeMessage } from "../management/types";
import { Icon } from "../shared/Icon";

function documentName(document: LibraryDocument, chinese: boolean): string {
  if (document.title) return document.title;
  return document.url.startsWith("urn:web-ink:pdf:")
    ? (chinese ? "未命名 PDF" : "Untitled PDF") : new URL(document.url).hostname;
}

export function LibraryDocuments({ records, selected, language, onSelect }: {
  records: Annotation[];
  selected?: string;
  language: Language;
  onSelect: (pageUrl?: string) => void;
}) {
  const chinese = language === "zh-CN";
  const [open, setOpen] = useState(false);
  const [catalog, setCatalog] = useState<LibraryDocumentPage>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const recent = useMemo(() => {
    const seen = new Set<string>();
    const result: LibraryDocument[] = [];
    for (const record of records) {
      if (seen.has(record.pageUrl)) continue;
      seen.add(record.pageUrl);
      result.push({ url: record.pageUrl, title: sourceName(record), updatedAt: record.updatedAt });
      if (result.length === 8) break;
    }
    return result;
  }, [records]);
  const unfiltered = useRef(recent);
  if (!selected && recent.length) unfiltered.current = recent;
  const read = useRef(0);
  async function load(offset?: number) {
    const generation = ++read.current;
    setBusy(true);
    setError(undefined);
    try {
      const page = await request<LibraryDocumentPage>({ type: "library.documents",
        ...(offset === undefined ? {} : { offset }) });
      if (generation !== read.current) return;
      setCatalog(current => offset === undefined ? page
        : { ...page, items: [...(current?.items ?? []), ...page.items.filter(item => !current?.items.some(old => old.url === item.url))] });
    } catch (cause) {
      if (generation === read.current) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (generation === read.current) setBusy(false);
    }
  }
  useEffect(() => {
    const listener = (message: NoticeMessage) => {
      if (message.type === "annotations.changed") {
        read.current++;
        setBusy(false);
        setCatalog(undefined);
      }
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => {
      read.current++;
      releaseChromeListener(() => chrome.runtime.onMessage.removeListener(listener));
    };
  }, []);
  const entries = catalog?.items ?? (selected ? unfiltered.current : recent);
  return (
    <nav className="library-documents" aria-label={chinese ? "文档" : "Documents"} data-expanded={open}>
      <div className="document-rail-title">
        <h2>{chinese ? "文档" : "Documents"}</h2>
        <button className="quiet document-rail-toggle" aria-expanded={open}
          onClick={() => setOpen(!open)}>{open ? (chinese ? "收起" : "Collapse") : (chinese ? "浏览文档" : "Browse documents")}</button>
      </div>
      <div className="document-rail-body">
        <button className="quiet document-entry" aria-current={!selected || undefined} onClick={() => onSelect()}>
          <Icon name="library" /><span>{chinese ? "全部标注" : "All annotations"}</span>
        </button>
        {entries.map(document => (
          <button className="quiet document-entry" key={document.url} aria-current={selected === document.url || undefined}
            title={documentName(document, chinese)} onClick={() => onSelect(document.url)}>
            <Icon name={document.url.startsWith("urn:web-ink:pdf:") ? "pdf" : "note"} />
            <span><span className="document-name">{documentName(document, chinese)}</span>
              <small>{document.url.startsWith("urn:web-ink:pdf:") ? "PDF" : new URL(document.url).hostname}
                {document.count === undefined ? "" : ` · ${document.count} ${chinese ? "条标注" : "annotations"}`}
                {document.updatedAt ? ` · ${shortDate(document.updatedAt, language)}` : ""}
              </small>
            </span>
          </button>
        ))}
        {error && <p className="hint" role="alert">{error}</p>}
        {(!catalog || catalog.nextOffset !== undefined) && <button
          className="quiet document-more" disabled={busy} onClick={() => void load(catalog?.nextOffset)}>
          {busy ? (chinese ? "正在加载文档…" : "Loading documents…")
            : catalog ? (chinese ? "更多文档" : "More documents") : (chinese ? "查看所有文档" : "View all documents")}
        </button>}
      </div>
    </nav>
  );
}
