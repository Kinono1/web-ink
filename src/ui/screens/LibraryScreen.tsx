import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { readPdfReadingPosition } from "../../pdf/public";
import { useLibraryContext } from "../contexts/ManagementContext";
import { AnnotationBrowser, Empty, FilterPopover } from "../management/components";
import { isPdf } from "../management/helpers";
import { Icon } from "../shared/Icon";
import type { PdfActions } from "../hooks/usePdfActions";
import { LibraryDocuments } from "./LibraryDocuments";
import "./library-workspace.css";

export function LibraryScreen({ visible, openPdf }: {
  visible: boolean;
  openPdf: PdfActions["openPdf"];
}) {
  const { language, t, annotations } = useLibraryContext();
  const { records, nextCursor, loading, loadRecords, query, setQuery, kind, setKind,
    color, setColor, tag, setTag, filterOpen, setFilterOpen, filterCount,
    selectedId, setSelectedId, activeDraft, libraryDocument, selectDocument } = annotations;
  const [libraryDetail, setLibraryDetail] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string>();
  const [resumePage, setResumePage] = useState<{ hash: string; page: number }>();
  const pdfRecord = libraryDocument ? records.find(isPdf) : undefined;
  const hash = pdfRecord?.target.documentHash;
  useEffect(() => {
    if (!visible || !hash) return;
    let active = true;
    void readPdfReadingPosition(hash).then(position => {
      if (active) setResumePage(position ? { hash, page: position.pageNumber } : undefined);
    });
    return () => { active = false; };
  }, [hash, visible]);
  const chinese = language === "zh-CN";
  const exportFiltered = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError(undefined);
    try {
      const { downloadLibraryExport } = await import("../management/backup-transfer");
      await downloadLibraryExport({ type: "markdown", query: {
        ...(libraryDocument ? { pageUrl: libraryDocument } : {}),
        ...(kind !== "all" ? { kind } : {}),
        ...(color ? { color } : {}),
        ...(tag ? { tag } : {}),
        ...(query.trim() ? { text: query.trim() } : {}),
      } });
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : String(cause));
    } finally { setExporting(false); }
  };
  const listPosition = useRef<{ top: number; id: string } | undefined>(undefined);
  const openLibraryDetail = useCallback((id: string) => {
    if (!libraryDetail && window.innerWidth <= 699) listPosition.current = { top: window.scrollY, id };
    setSelectedId(id);
    setLibraryDetail(true);
  }, [libraryDetail, setSelectedId]);
  const closeLibraryDetail = () => {
    setLibraryDetail(false);
  };
  useLayoutEffect(() => {
    const position = listPosition.current;
    if (libraryDetail || !position) return;
    listPosition.current = undefined;
    window.scrollTo({ top: position.top, behavior: "auto" });
    for (const row of document.querySelectorAll<HTMLButtonElement>("[data-annotation-id]"))
      if (row.dataset.annotationId === position.id) { row.focus({ preventScroll: true }); break; }
  }, [libraryDetail]);
  if (!visible) return null;
  const match = !libraryDocument && libraryDetail ? records.find(record => record.id === selectedId) : undefined;
  return (
    <section className="library-shell">
      <div className="library-tools">
        <label className="search">
          <Icon name="search" />
          <input
            aria-label={t.search}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t.search}
          />
        </label>
        <button
          className={filterOpen ? "quiet selected" : "quiet"}
          aria-expanded={filterOpen}
          onClick={() => setFilterOpen((value) => !value)}
        >
          <Icon name="filter" />
          {t.filter}
          {filterCount ? (
            <span className="filter-count">{filterCount}</span>
          ) : null}
        </button>
        {(query.trim() || filterCount > 0 || libraryDocument) && <button className="quiet" disabled={exporting || loading || !records.length}
          onClick={() => void exportFiltered()}>
          {exporting ? (chinese ? "正在导出…" : "Exporting…") : (chinese ? "导出结果" : "Export results")}
        </button>}
        {filterOpen ? (
          <FilterPopover
            language={language}
            t={t}
            kind={kind}
            color={color}
            tag={tag}
            records={records}
            pageUrl={libraryDocument}
            text={query}
            setKind={setKind}
            setColor={setColor}
            setTag={setTag}
            clear={() => {
              setKind("all");
              setColor("");
              setTag("");
            }}
          />
        ) : null}
      </div>
      {exportError && <p className="hint" role="alert">{exportError}</p>}
      <div className="library-workspace">
        <LibraryDocuments records={records} selected={libraryDocument} language={language} onSelect={(url) => {
          setLibraryDetail(false);
          selectDocument(url);
        }} />
        <div className="library-results" aria-busy={loading}>
          {(match || (pdfRecord && resumePage && resumePage.hash === hash)) && <div className="detail-actions library-document-actions">
            {match && <button className="quiet" onClick={() => { setLibraryDetail(false); selectDocument(match.pageUrl); }}>
              {chinese ? "查看此文档的标注" : "View annotations for this document"}
            </button>}
            {pdfRecord && resumePage && resumePage.hash === hash && <button className="quiet" onClick={() => openPdf(pdfRecord, true)}>
              {chinese ? `继续阅读 · 第 ${resumePage.page} 页` : `Resume reading · Page ${resumePage.page}`}
            </button>}
          </div>}
          {(records.length || activeDraft) ? <AnnotationBrowser
            detailOpen={libraryDetail}
            onBack={closeLibraryDetail}
            annotations={annotations}
            setSelectedId={openLibraryDetail}
            states={{}}
            language={language}
            t={t}
            onOpenPdf={openPdf}
          /> : null}
          {!records.length && !activeDraft && !loading ? (
            <Empty
              title={query || filterCount ? t.noResults : t.libraryEmptyTitle}
              text={query || filterCount ? "" : t.libraryEmptyText}
            />
          ) : null}
          {loading ? (
            <p className="loading" role="status">
              {t.loading}
            </p>
          ) : null}
          {nextCursor && !loading ? (
            <button
              className="load-more"
              onClick={() => void loadRecords(true, nextCursor)}
            >
              {t.loadMore}
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
