import { useEffect, useRef, useState } from "react";
import { RequestError, request } from "../../core/client";
import { MAX_BACKUP_BYTES } from "../../core/validation";
import type { BackupEnvelope, ImportPreview, LibraryClearResult } from "../../core/model";
import { readAnnotationPresets, saveAnnotationPresets, type AnnotationPreset } from "../../core/annotation-presets";
import { AnnotationPresetEditor } from "../AnnotationPresets";
import { useSettingsContext } from "../contexts/ManagementContext";
import { SettingsView } from "../management/components";
import { download } from "../management/helpers";

type PreparedBackup = { preview: ImportPreview; fileName: string } & (
  { type: "json"; backup: unknown } | { type: "archive"; file: File; tokens: string[] }
);

export function SettingsScreen({ visible }: { visible: boolean }) {
  const { preferences, loadRecords, setError, setNotice } = useSettingsContext();
  const { settings, language, t, saveSettings, selectionToolbarEnabled,
    selectionToolbarSaving, toggleSelectionToolbar } = preferences;
  const [presetEditor, setPresetEditor] = useState<AnnotationPreset[]>();
  const [presetsLoading, setPresetsLoading] = useState(false);
  const presetDraft = useRef(false);
  const presetSaving = useRef(false);
  const presetTrigger = useRef<HTMLElement | null>(null);
  const [prepared, setPrepared] = useState<PreparedBackup>();
  const [exporting, setExporting] = useState(false);
  const exportInProgress = useRef(false);
  const [readingBackup, setReadingBackup] = useState(false);
  const importGeneration = useRef(0);
  const previewController = useRef<AbortController | undefined>(undefined);
  const writingBackup = useRef(false);
  const [overwrite, setOverwrite] = useState(false);
  const [busyImport, setBusyImport] = useState(false);
  const [clearState, setClearState] = useState<"idle" | "confirming" | "busy">("idle");
  const [readingHistoryPending, setReadingHistoryPending] = useState(false);
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (!presetDraft.current && !presetSaving.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => {
      window.removeEventListener("beforeunload", guard);
      previewController.current?.abort();
    };
  }, []);
  const exportBackup = async (format: "json" | "archive" | "markdown") => {
    if (exportInProgress.current) return;
    exportInProgress.current = true;
    if (format !== "json") setExporting(true);
    setError(undefined);
    try {
      if (format === "json") {
        const result = await request<BackupEnvelope>({ type: "backup.export" });
        download("web-ink-backup.json", JSON.stringify(result), "application/json");
      } else {
        const { downloadLibraryExport } = await import("../management/backup-transfer");
        await downloadLibraryExport(format === "archive" ? { type: "export" } : { type: "markdown", query: {} });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      exportInProgress.current = false;
      if (format !== "json") setExporting(false);
    }
  };
  const readImport = async (file: File | undefined) => {
    if (writingBackup.current) return;
    const generation = ++importGeneration.current;
    previewController.current?.abort();
    setPrepared(undefined);
    setOverwrite(false);
    setReadingBackup(false);
    setError(undefined);
    if (!file) return;
    const archive = /\.jsonl$/i.test(file.name);
    if (!archive && file.size > MAX_BACKUP_BYTES) {
      setError(language === "zh-CN" ? "单份导入文件超过 20 MiB。" : "The import file exceeds 20 MiB.");
      return;
    }
    setReadingBackup(true);
    const controller = new AbortController();
    previewController.current = controller;
    try {
      if (archive) {
        const { restoreLibraryArchive } = await import("../management/backup-transfer");
        const { preview, tokens } = await restoreLibraryArchive(file, { mode: "preview", signal: controller.signal });
        if (generation === importGeneration.current)
          setPrepared({ type: "archive", file, preview, tokens, fileName: file.name });
      } else {
        const backup: unknown = JSON.parse(await file.text());
        if (generation !== importGeneration.current) return;
        const preview = await request<ImportPreview>({ type: "backup.preview", backup, verifyCommit: true });
        if (generation === importGeneration.current)
          setPrepared({ type: "json", backup, preview, fileName: file.name });
      }
    } catch (cause) {
      if (generation === importGeneration.current) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (generation === importGeneration.current) setReadingBackup(false);
    }
  };
  const importBackup = async () => {
    if (!prepared || readingBackup || writingBackup.current) return;
    writingBackup.current = true;
    setBusyImport(true);
    try {
      let result: ImportPreview;
      if (prepared.type === "archive") {
        const { restoreLibraryArchive } = await import("../management/backup-transfer");
        const restored = await restoreLibraryArchive(prepared.file, { mode: "import", overwrite, tokens: prepared.tokens });
        result = restored.preview;
      } else {
        result = await request<ImportPreview>({
          type: "backup.import", backup: prepared.backup, overwrite,
          ...(prepared.preview.previewToken ? { previewToken: prepared.preview.previewToken } : {}),
        });
      }
      const replaced = overwrite ? result.conflicts : 0;
      const skipped = result.total - result.added - replaced;
      setNotice(language === "zh-CN"
        ? `${t.importDone}（新增 ${result.added}，覆盖 ${replaced}，跳过 ${skipped}）`
        : `${t.importDone} (${result.added} added, ${replaced} replaced, ${skipped} skipped)`);
      setPrepared(undefined);
      setOverwrite(false);
      await loadRecords();
    } catch (cause) {
      if (cause instanceof RequestError && cause.code === "CONFLICT") {
        setPrepared(undefined);
        setOverwrite(false);
        setError(language === "zh-CN" ? "预览后的标注已变化。请重新选择备份并检查预览。"
          : "Annotations changed after preview. Choose the backup again and review it.");
      } else setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      writingBackup.current = false;
      setBusyImport(false);
    }
  };
  const clearLibrary = async () => {
    setClearState("busy");
    try {
      const result = await request<LibraryClearResult>({ type: "library.clear" });
      setReadingHistoryPending(result.readingHistoryPending === true);
      setNotice(language === "zh-CN" ? `${t.deleteAllDone} 共 ${result.annotations} 条。`
        : `${t.deleteAllDone} ${result.annotations} records removed.`);
      await loadRecords();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setClearState("idle");
    }
  };
  const retryReadingHistory = async () => {
    setClearState("busy");
    try {
      await request({ type: "library.clearReadingHistory" });
      setReadingHistoryPending(false);
      setNotice(language === "zh-CN" ? "已清理 PDF 阅读记录。" : "PDF reading history cleared.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally { setClearState("idle"); }
  };
  const editPresets = () => {
    if (presetsLoading) return;
    presetTrigger.current = document.activeElement as HTMLElement;
    setPresetsLoading(true);
    void readAnnotationPresets(language)
      .then(setPresetEditor)
      .finally(() => setPresetsLoading(false));
  };
  return (
    <>
      {visible ? (
        <SettingsView
          settings={settings}
          t={t}
          language={language}
          saveSettings={saveSettings}
          exportJson={() => void exportBackup("json")}
          exportArchive={() => void exportBackup("archive")}
          exportMarkdown={() => void exportBackup("markdown")}
          exporting={exporting}
          readImport={readImport}
          preview={prepared?.preview}
          previewFileName={prepared?.fileName}
          readingBackup={readingBackup}
          overwrite={overwrite}
          setOverwrite={setOverwrite}
          busyImport={busyImport}
          importBackup={importBackup}
          presetsLoading={presetsLoading}
          selectionToolbarEnabled={selectionToolbarEnabled}
          selectionToolbarSaving={selectionToolbarSaving}
          toggleSelectionToolbar={() => void toggleSelectionToolbar()}
          onPresets={editPresets}
          clearLibrary={() => void clearLibrary()}
          clearState={clearState}
          setClearState={setClearState}
          retryReadingHistory={readingHistoryPending ? () => void retryReadingHistory() : undefined}
        />
      ) : null}
      {presetEditor && (
        <div className="dialog-backdrop">
          <AnnotationPresetEditor
            presets={presetEditor}
            language={language}
            onSave={saveAnnotationPresets}
            onDirtyChange={(dirty) => { presetDraft.current = dirty; }}
            onSavingChange={(writing) => { presetSaving.current = writing; }}
            onClose={() => {
              setPresetEditor(undefined);
              presetTrigger.current?.focus();
            }}
          />
        </div>
      )}
    </>
  );
}
