import type { ImportPreview, Language, Settings } from "../../../core/model";
import type { COPY } from "../copy";
import { StoragePanel } from "../../StoragePanel";
import { BuildInfo } from "../../BuildInfo";
import { PencilSettings } from "../../PencilSettings";
import { SelectionToolbarSwitch } from "./common";
import { ColorPicker } from "./detail";

export function SettingsView({ settings, t, language, saveSettings, exportJson, exportArchive, exportMarkdown, exporting = false,
  readImport, preview, previewFileName, readingBackup = false, overwrite, setOverwrite, busyImport, importBackup, onPresets,
  presetsLoading = false, selectionToolbarEnabled, selectionToolbarSaving = false,
  toggleSelectionToolbar, clearLibrary, clearState = "idle", setClearState, retryReadingHistory }: {
  settings: Settings; t: (typeof COPY)[Language]; language: Language;
  saveSettings: (patch: Partial<Settings>) => void;
  exportJson: () => void; exportArchive?: () => void; exportMarkdown: () => void; exporting?: boolean;
  readImport: (file: File | undefined) => void;
  preview?: ImportPreview; previewFileName?: string; readingBackup?: boolean; overwrite: boolean; setOverwrite: (value: boolean) => void;
  busyImport: boolean; importBackup: () => void;
  onPresets?: () => void; presetsLoading?: boolean;
  selectionToolbarEnabled: boolean; selectionToolbarSaving?: boolean;
  toggleSelectionToolbar: () => void;
  clearLibrary?: () => void;
  clearState?: "idle" | "confirming" | "busy";
  setClearState?: (state: "idle" | "confirming") => void;
  retryReadingHistory?: () => void;
}) {
  return (
    <section className="settings-view">
      <section className="settings-group">
        <h2>{t.preferences}</h2>
        <label>{t.theme}
          <select aria-label={t.theme} value={settings.theme ?? "system"}
            onChange={(event) => saveSettings({ theme: event.target.value as Settings["theme"] })}>
            <option value="system">{t.system}</option>
            <option value="light">{t.light}</option>
            <option value="dark">{t.dark}</option>
          </select>
        </label>
        <label>{t.language}
          <select aria-label={t.language} value={settings.language}
            onChange={(event) => saveSettings({ language: event.target.value as Language })}>
            <option value="zh-CN">{t.chinese}</option>
            <option value="en">{t.english}</option>
          </select>
        </label>
        <label className="switch-row">
          <input aria-label={t.reduceMotion} type="checkbox" checked={settings.reduceMotion === true}
            onChange={(event) => saveSettings({ reduceMotion: event.target.checked })} />{t.reduceMotion}
        </label>
        <label className="switch-row">
          <input aria-label={t.reduceTransparency} type="checkbox" checked={settings.reduceTransparency === true}
            onChange={(event) => saveSettings({ reduceTransparency: event.target.checked })} />{t.reduceTransparency}
        </label>
        <label>{t.defaultColor}
          <ColorPicker value={settings.defaultColor}
            onChange={(color) => saveSettings({ defaultColor: color })} label={t.customColor} />
        </label>
        <PencilSettings language={language} />
        <SelectionToolbarSwitch enabled={selectionToolbarEnabled} saving={selectionToolbarSaving}
          onToggle={toggleSelectionToolbar} t={t} describe />
        {onPresets && <button className="quiet" disabled={presetsLoading} onClick={onPresets}>
          {language === "zh-CN" ? "标注预设…" : "Annotation presets…"}</button>}
      </section>
      <StoragePanel language={language} />
      <section className="settings-group">
        <h2>{t.backup}</h2>
        <p className="hint">{t.localDataNotice}</p>
        <div className="detail-actions">
          <button className="quiet" disabled={exporting} onClick={exportJson}>{t.downloadJson}</button>
          {exportArchive && <button className="quiet" disabled={exporting} onClick={exportArchive}>
            {language === "zh-CN" ? "下载分卷备份" : "Download volume backup"}
          </button>}
          <button className="quiet" disabled={exporting} onClick={exportMarkdown}>{t.downloadMarkdown}</button>
        </div>
        {exporting && <p role="status">{language === "zh-CN" ? "正在准备下载…" : "Preparing download…"}</p>}
        <label className="file-input">{t.chooseFile}
          <input type="file" accept="application/json,.json,.jsonl" disabled={busyImport}
            onChange={(event) => {
              const input = event.currentTarget;
              void readImport(input.files?.[0]);
              input.value = "";
            }} />
        </label>
        {readingBackup && <p role="status">{language === "zh-CN" ? "正在核对备份…" : "Checking backup…"}</p>}
        {preview ? (
          <div className="import-preview">
            {previewFileName && <strong className="backup-file-name">{previewFileName}</strong>}
            <p>{t.importSummary(preview)}</p>
            <label className="switch-row">
              <input type="checkbox" disabled={busyImport} checked={overwrite}
                onChange={(event) => setOverwrite(event.target.checked)} />{" "}
              {t.overwrite}
            </label>
            <button className="primary" disabled={busyImport} onClick={importBackup}>
              {busyImport ? t.importing : t.import}</button>
          </div>
        ) : null}
        <p className="hint">{t.importSettings}</p>
      </section>
      {clearLibrary && setClearState ? (
        <section className="settings-group">
          <h2>{t.deleteAllTitle}</h2>
          <p className="hint">{t.deleteAllHint}</p>
          {retryReadingHistory && <button className="quiet" disabled={clearState !== "idle"} onClick={retryReadingHistory}>
            {language === "zh-CN" ? "重试清理 PDF 阅读记录" : "Retry PDF history cleanup"}
          </button>}
          {clearState === "idle" ? (
            <div className="detail-actions">
              <button className="quiet danger" onClick={() => setClearState("confirming")}>{t.deleteAll}</button>
            </div>
          ) : (
            <div className="detail-actions">
              <button className="danger" disabled={clearState === "busy"} onClick={clearLibrary}>
                {clearState === "busy" ? t.deletingAll : t.deleteAllConfirm}</button>
              <button className="quiet" disabled={clearState === "busy"} onClick={() => setClearState("idle")}>{t.cancel}</button>
            </div>
          )}
        </section>
      ) : null}
      <BuildInfo language={language} />
    </section>
  );
}
