import { useMemo, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { RequestError, request, releaseChromeListener } from "../../core/client";
import type { PdfFocusResult } from "../../core/sidebar";
import type { Annotation, Language, PdfOpenResult, PdfTabContext } from "../../core/model";
import {
  ieeeFailureMessage,
  readPdfPaperIdentity,
  readPdfReadingPosition,
  rememberPdfPaperReopen,
  type IeeePdfDiagnostic,
} from "../../pdf/public";
import { COPY } from "../management/copy";
import { isPdf, pdfReaderUrl } from "../management/helpers";
import { openPdfTab } from "../management/openPdf";
import type { Mode, NoticeMessage, TabContext } from "../management/types";

export function usePdfActions({
  mode, tab, pdfContext, activeDocument, documentVersion, language, setError,
}: {
  mode: Mode;
  tab: TabContext;
  pdfContext?: PdfTabContext;
  activeDocument: RefObject<{ version: number }>;
  documentVersion: number;
  language: Language;
  setError: (message: string) => void;
}) {
  const [openingPdf, setOpeningPdf] = useState(false);
  const [preparationStage, setPreparationStage] = useState<string>();
  const [pdfActionError, setPdfActionError] = useState<string>();
  const [ieeeDiagnostic, setIeeeDiagnostic] = useState<IeeePdfDiagnostic>();
  const pdfOpenPending = useRef(false);
  const t = COPY[language];
  // The observer increments its ref synchronously; this clears displayed errors
  // before paint while pending action completions still check the same ref.
  useLayoutEffect(() => {
    setPdfActionError(undefined);
    setIeeeDiagnostic(undefined);
  }, [documentVersion]);
  useEffect(() => {
    const listener = (message: NoticeMessage) => {
      if (
        message.type === "pdf.preparation.changed" &&
        mode === "sidepanel" && message.tabId === tab.id && pdfOpenPending.current
      )
        setPreparationStage(message.stage ?? message.diagnostic?.phase);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => {
      releaseChromeListener(() => chrome.runtime.onMessage.removeListener(listener));
    };
  }, [mode, tab.id]);
  return useMemo(() => {
    const showPdf = async (record?: Annotation, resume = false) => {
      if (pdfOpenPending.current) return;
      pdfOpenPending.current = true;
      setOpeningPdf(true);
      try {
        const identity = record && isPdf(record)
          ? await readPdfPaperIdentity(record.target.documentHash, record.target.sourceUrl)
          : undefined;
        const url = new URL(pdfReaderUrl(chrome.runtime.getURL("/pdf.html"), record, identity));
        if (record && isPdf(record) && (resume || url.protocol === "chrome-extension:")) {
          const live = await request<PdfFocusResult | null>({
            type: "pdf.annotation.focus", id: record.id, hash: record.target.documentHash,
            ...(resume ? { resume: true } : {}),
          }).catch(() => null);
          if (live && Number.isSafeInteger(live.tabId)) {
            const tab = await chrome.tabs.update(live.tabId, { active: true });
            if (tab?.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
            if (!live.positioned) setError(language === "zh-CN"
              ? "已打开阅读器。处理当前操作后再定位此标注。"
              : "The reader is open. Finish the current action, then try locating the annotation again.");
            return;
          }
        }
        if (record && isPdf(record) && url.protocol === "chrome-extension:") {
          if (resume) url.searchParams.delete("page");
          else url.searchParams.set("annotation", record.id);
        }
        const tabId = await openPdfTab(url.href);
        if (record && isPdf(record) && url.protocol === "https:") {
          const saved = resume ? await readPdfReadingPosition(record.target.documentHash) : undefined;
          await rememberPdfPaperReopen(saved ? { ...record.target, pageNumber: saved.pageNumber } : record.target,
            identity?.doi, tabId);
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        pdfOpenPending.current = false;
        setOpeningPdf(false);
      }
    };
    const openCurrentPdf = (candidateUrl?: string, accessMode?: "site-session") => {
      if (tab.id === undefined || pdfContext?.currentReader || pdfOpenPending.current)
        return;
      pdfOpenPending.current = true;
      setOpeningPdf(true);
      setPdfActionError(undefined);
      const expectedDocument = activeDocument.current.version;
      setPreparationStage("identify");
      setIeeeDiagnostic(undefined);
      void request<PdfOpenResult>({
        type: "pdf.openCurrent",
        tabId: tab.id,
        ...(tab.windowId !== undefined ? { windowId: tab.windowId } : {}),
        ...(tab.url ? { expectedUrl: tab.url } : {}),
        ...(candidateUrl ? { candidateUrl } : {}),
        ...(accessMode ? { accessMode } : {}),
      })
        .catch((cause) => {
          if (expectedDocument !== activeDocument.current.version) return;
          const message = cause instanceof Error ? cause.message : String(cause);
          setPdfActionError(
            cause instanceof RequestError && cause.code
              ? ieeeFailureMessage(cause.code, language) ?? message
              : `${message} ${t.refreshPdfHint}`,
          );
          if (cause instanceof RequestError) setIeeeDiagnostic(cause.diagnostic);
        })
        .finally(() => {
          pdfOpenPending.current = false;
          setOpeningPdf(false);
          setPreparationStage(undefined);
        });
    };
    const openIeeeSessionPdf = async (candidateUrl?: string) => {
      const origin = { origins: ["https://ieeexplore.ieee.org/*"] };
      try {
        const granted = await chrome.permissions.contains(origin);
        if (granted || await chrome.permissions.request(origin)) {
          openCurrentPdf(candidateUrl, "site-session");
          return;
        }
      } catch {
        // A revoked extension context is handled as a denied IEEE host grant.
      }
      setError(t.ieeePermissionDenied);
    };
    const openLocalPdf = () => {
      void chrome.tabs.create({ url: chrome.runtime.getURL("pdf.html?open=local") }).catch((cause) => {
        setError(cause instanceof Error ? cause.message : String(cause));
      });
    };
    const openLibrary = () => {
      window.open(chrome.runtime.getURL("library.html"));
    };
    const openPdf = (record?: Annotation, resume?: boolean) => {
      void showPdf(record, resume);
    };
    const showHeaderPdfAction =
      !pdfContext?.currentReader && (!pdfContext || pdfContext.candidates.length <= 1);
    const isIeeeSession = pdfContext?.publisher === "ieee";
    const isIeeeCandidate = (candidate: PdfTabContext["candidates"][number]) => {
      const url = new URL(candidate.url);
      return url.origin === "https://ieeexplore.ieee.org" && !url.username && !url.password;
    };
    const ieeeCandidates = isIeeeSession
      ? pdfContext?.candidates.filter(isIeeeCandidate) ?? []
      : [];
    const publicCandidates = isIeeeSession
      ? pdfContext?.candidates.filter(candidate => !isIeeeCandidate(candidate)) ?? []
      : [];
    const cancelCurrentPdf = () => {
      void request({
        type: "pdf.cancelCurrent", tabId: tab.id,
        ...(tab.windowId !== undefined ? { windowId: tab.windowId } : {}),
        ...(tab.url ? { expectedUrl: tab.url } : {}),
      }).catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
    };
    return {
      openingPdf,
      preparationStage,
      pdfActionError,
      setPdfActionError,
      ieeeDiagnostic,
      openCurrentPdf,
      openIeeeSessionPdf,
      openLocalPdf,
      openLibrary,
      openPdf,
      showHeaderPdfAction,
      isIeeeSession,
      ieeeCandidates,
      publicCandidates,
      cancelCurrentPdf,
    };
  }, [openingPdf, preparationStage, pdfActionError, ieeeDiagnostic, mode, tab, pdfContext, activeDocument, language, setError]);
}
export type PdfActions = ReturnType<typeof usePdfActions>;
