import { matchesAnnotation } from "../core/annotation-query";
import { parseBackup, serializeBackup, toMarkdown } from "../core/backup";
import {
  archiveObject, BACKUP_TRANSFER_PORT, MAX_VOLUME_LINE, readArchiveHeader,
  type ArchiveHeader, type ArchiveManifest, type BackupTransferReply, type BackupTransferRequest,
} from "../core/backup-archive";
import type { Annotation, ImportPreview } from "../core/model";
import { ValidationError } from "../core/validation";
import { importBackupVolumes, previewBackup, type BackupVolume } from "./data/backup";
import { readSettings } from "./data/settings";
import { pageKeyForMode } from "./data/validation";
import { getDatabase } from "./database";
import { validateAnnotationQuery } from "./query";
import { fail, observeBackgroundTask, ok, requestFailure } from "./request-result";

const VOLUME_BYTES = 4 * 1024 * 1024;
const VOLUME_RECORDS = 2_000;
type ExportRequest = Extract<BackupTransferRequest, { type: "export" | "markdown" }>;

async function streamExport(
  request: ExportRequest, stopped: () => boolean, sendText: (text: string) => void,
): Promise<number> {
  const query = request.type === "markdown"
    ? validateAnnotationQuery(request.query, true, pageKeyForMode) : undefined;
  const settings = query ? undefined : await readSettings();
  const db = getDatabase();
  const snapshot = crypto.randomUUID();
  const header: ArchiveHeader = { format: "web-ink-volumes", version: 1, snapshot };
  const exportedAt = new Date().toISOString();
  let volume: Annotation[] = [];
  let bytes = 0, total = 0, volumes = 0;
  const encoder = new TextEncoder();
  const flush = () => {
    if (query) {
      sendText(toMarkdown(volume, volumes === 0) + "\n");
    } else {
      const backup = serializeBackup(volume, volumes === 0 ? settings : undefined);
      backup.exportedAt = exportedAt;
      sendText(JSON.stringify({ snapshot, index: volumes, backup }) + "\n");
    }
    total += volume.length;
    volumes++;
    volume = [];
    bytes = 0;
  };
  if (!query) sendText(JSON.stringify(header) + "\n");
  await db.transaction("r", db.annotations, () => db.annotations.each((record) => {
    if (stopped()) throw new Error("Backup export cancelled");
    if (query && !matchesAnnotation(record, query)) return;
    const size = encoder.encode(JSON.stringify(record)).byteLength + 1;
    if (volume.length >= VOLUME_RECORDS || (volume.length && bytes + size > VOLUME_BYTES)) flush();
    volume.push(record);
    bytes += size;
  }));
  if (volume.length || volumes === 0) flush();
  if (!query) {
    const manifest: ArchiveManifest = { snapshot, volumes, total };
    sendText(JSON.stringify(manifest) + "\n");
  }
  return total;
}

function beginRestore(request: Extract<BackupTransferRequest, { type: "begin" }>) {
  const { snapshot } = readArchiveHeader(request.header);
  const importing = request.mode === "import";
  if (!importing && request.mode !== "preview") throw new ValidationError("Invalid backup operation");
  if (importing && typeof request.overwrite !== "boolean") throw new ValidationError("Invalid overwrite setting");
  const ids = new Set<string>();
  const volumes: BackupVolume[] = [];
  const summary: ImportPreview = { added: 0, identical: 0, conflicts: 0, total: 0 };
  let index = 0;
  let exportedAt: string | undefined;
  return {
    async part(request: Extract<BackupTransferRequest, { type: "part" }>) {
      const part = archiveObject(request.line, MAX_VOLUME_LINE);
      if (part.snapshot !== snapshot || part.index !== index)
        throw new ValidationError("Backup volumes are missing, reordered or from different snapshots");
      const backup = parseBackup(part.backup);
      if (exportedAt !== undefined && exportedAt !== backup.exportedAt)
        throw new ValidationError("Backup volumes are from different snapshots");
      exportedAt = backup.exportedAt;
      for (const annotation of backup.annotations) {
        if (ids.has(annotation.id)) throw new ValidationError("Backup archive contains duplicate IDs");
        ids.add(annotation.id);
      }
      index++;
      if (importing) {
        if (!request.previewToken || !/^[a-f0-9]{64}$/.test(request.previewToken))
          throw new ValidationError("Backup volume has no verified preview");
        volumes.push({ annotations: backup.annotations, previewToken: request.previewToken });
        return undefined;
      }
      const preview = await previewBackup(backup.annotations, true);
      for (const key of ["added", "identical", "conflicts", "total"] as const) summary[key] += preview[key];
      return preview.previewToken;
    },
    finish(line: string) {
      const manifest = archiveObject(line);
      if (index === 0 || manifest.snapshot !== snapshot || manifest.volumes !== index || manifest.total !== ids.size)
        throw new ValidationError("Backup manifest does not match the volumes and record count");
      return importing ? importBackupVolumes(volumes, request.overwrite === true) : Promise.resolve(summary);
    },
    importing,
  };
}

/** Keep whole-library transfer on the same extension-only surface as ordinary backups. */
export function installBackupTransfer(onImport: () => Promise<void>) {
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== BACKUP_TRANSFER_PORT) return;
    const sender = port.sender;
    if (sender?.id !== chrome.runtime.id || (sender.frameId ?? 0) !== 0 ||
      sender.url?.split(/[?#]/, 1)[0] !== chrome.runtime.getURL("library.html")) {
      port.disconnect();
      return;
    }
    let open = true, busy = false, complete = false;
    let restore: ReturnType<typeof beginRestore> | undefined;
    port.onDisconnect.addListener(() => { open = false; });
    const send = (reply: BackupTransferReply) => {
      if (open) port.postMessage(reply);
    };
    const handle = async (request: BackupTransferRequest) => {
      if (!request || typeof request !== "object") throw new ValidationError("Invalid backup transfer");
      if (!restore && (request.type === "export" || request.type === "markdown")) {
        complete = true;
        const total = await streamExport(request, () => !open, (text) => send(ok({ type: "text", text })));
        send(ok({ type: "exported", total }));
      } else if (!restore && request.type === "begin") {
        restore = beginRestore(request);
        send(ok({ type: "ready" }));
      } else if (restore && request.type === "part") {
        const previewToken = await restore.part(request);
        send(ok({ type: "part", previewToken }));
      } else if (restore && request.type === "finish") {
        complete = true;
        const summary = await restore.finish(request.manifest);
        if (summary && restore.importing) observeBackgroundTask(onImport(), "backup import notification");
        send(summary ? ok({ type: "finished", summary }) :
          fail("Annotations changed after preview. Review the backup again.", "CONFLICT"));
      } else throw new ValidationError("Unexpected backup transfer message");
    };
    port.onMessage.addListener((request: BackupTransferRequest) => {
      if (busy || complete) return;
      busy = true;
      void handle(request).catch((cause) => {
        complete = true;
        if (open) send(requestFailure(cause, "backup transfer", "Backup transfer failed."));
      }).finally(() => { busy = false; });
    });
  });
}
