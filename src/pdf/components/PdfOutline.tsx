import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";
import { Icon } from "../../ui/shared/Icon";
import { usePdfUI } from "../contexts/PdfUIContext";

type OutlineItem = NonNullable<Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>>[number];

export function PdfOutline({ document, onJump, onClose }: {
  document: PDFDocumentProxy;
  onJump: (page: number) => void;
  onClose: () => void;
}) {
  const { t } = usePdfUI();
  const [items, setItems] = useState<OutlineItem[]>();
  const [error, setError] = useState(false);
  const generation = useRef(0);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const run = ++generation.current;
    void document.getOutline().then(
      result => { if (generation.current === run) setItems(result ?? []); },
      () => { if (generation.current === run) { setError(true); setItems([]); } },
    );
    return () => { generation.current++; };
  }, [document]);

  async function open(item: OutlineItem) {
    const run = ++generation.current;
    setError(false);
    try {
      const destination = typeof item.dest === "string" ? await document.getDestination(item.dest) : item.dest;
      const index = destination?.[0];
      const page = typeof index === "number" ? index + 1 : index ? (await document.getPageIndex(index)) + 1 : 0;
      if (generation.current !== run) return;
      if (!Number.isSafeInteger(page) || page < 1 || page > document.numPages) throw Error("Invalid PDF destination.");
      onJump(page);
    } catch {
      if (generation.current === run) setError(true);
    }
  }
  function list(children: OutlineItem[], depth = 0) {
    if (depth > 12) return null;
    const occurrences = new Map<string, number>();
    return <ul>{children.slice(0, 500).map((item) => {
      const identity = JSON.stringify([item.title, item.dest, item.url]);
      const occurrence = occurrences.get(identity) ?? 0;
      occurrences.set(identity, occurrence + 1);
      return <li key={`${identity}/${occurrence}`}>
        {item.dest ? <button className="quiet" onClick={() => void open(item)}>{item.title}</button>
          : <span>{item.title}</span>}
        {item.items.length > 0 && list(item.items, depth + 1)}
      </li>;
    })}</ul>;
  }
  return (
    <aside className="pdf-notes pdf-outline" id="pdf-outline" aria-label={t("文档目录", "Document outline")}>
      <div className="pdf-notes-header">
        <h2>{t("目录", "Outline")}</h2>
        <button className="quiet icon-button" ref={close} aria-label={t("关闭目录", "Close outline")} onClick={onClose}><Icon name="close" /></button>
      </div>
      {error && <p role="alert">{t("无法打开该目录位置。", "Could not open that outline destination.")}</p>}
      {items === undefined ? <p role="status">{t("正在读取目录…", "Reading outline…")}</p>
        : items.length ? list(items) : !error && <p>{t("这份 PDF 没有内置目录。", "This PDF has no built-in outline.")}</p>}
    </aside>
  );
}
