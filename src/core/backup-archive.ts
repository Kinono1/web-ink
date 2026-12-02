import type { AnnotationQuery, ImportPreview, Result } from "./model";
import { MAX_BACKUP_BYTES, ValidationError } from "./validation";

export const BACKUP_TRANSFER_PORT = "web-ink-backup-transfer";

// Each line carries a legacy-sized envelope plus a small archive identifier and index.
export const MAX_VOLUME_LINE = MAX_BACKUP_BYTES + 1024;

export type ArchiveHeader = { format: "web-ink-volumes"; version: 1; snapshot: string };
export type ArchiveManifest = { snapshot: string; volumes: number; total: number };
export type BackupTransferRequest =
  | { type: "export" }
  | { type: "markdown"; query: AnnotationQuery }
  | { type: "begin"; mode: "preview" | "import"; header: string; overwrite?: boolean }
  | { type: "part"; line: string; previewToken?: string }
  | { type: "finish"; manifest: string };
export type BackupTransferReply = Result<
  | { type: "text"; text: string }
  | { type: "exported"; total: number }
  | { type: "ready" }
  | { type: "part"; previewToken?: string }
  | { type: "finished"; summary: ImportPreview }
>;

export function archiveObject(line: unknown, limit = 1024): Record<string, unknown> {
  if (typeof line !== "string" || line.length > limit)
    throw new ValidationError("Invalid backup archive line size");
  let value: unknown;
  try { value = JSON.parse(line); } catch { throw new ValidationError("Invalid backup archive JSON"); }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new ValidationError("Invalid backup archive record");
  return value as Record<string, unknown>;
}

export function readArchiveHeader(line: unknown): ArchiveHeader {
  const { format, version, snapshot } = archiveObject(line);
  if (format !== "web-ink-volumes" || version !== 1 ||
    typeof snapshot !== "string" || !/^[a-f0-9-]{36}$/.test(snapshot))
    throw new ValidationError("Unknown backup archive format");
  return { format, version, snapshot };
}
