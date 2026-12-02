import {
  BACKUP_TRANSFER_PORT, MAX_VOLUME_LINE, type BackupTransferReply, type BackupTransferRequest,
} from "../../core/backup-archive";
import { RequestError } from "../../core/client";
import { ValidationError } from "../../core/validation";
import { downloadBlob } from "./helpers";

type Reply = Extract<BackupTransferReply, { ok: true }>["data"];
type RestoreMode = { mode: "preview"; signal: AbortSignal } | {
  mode: "import"; overwrite: boolean; tokens: string[];
};

function send(
  port: chrome.runtime.Port, request: BackupTransferRequest,
  receiveText?: (text: string) => void, signal?: AbortSignal,
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const cleanup = () => {
      port.onDisconnect.removeListener(disconnected);
      port.onMessage.removeListener(receive);
      signal?.removeEventListener("abort", aborted);
    };
    const disconnected = () => {
      const cause = chrome.runtime.lastError?.message;
      cleanup();
      reject(new Error(cause ?? "Backup transfer disconnected."));
    };
    const aborted = () => {
      cleanup();
      reject(signal?.reason);
    };
    const receive = (reply: BackupTransferReply) => {
      if (reply.ok && reply.data.type === "text" && receiveText) {
        receiveText(reply.data.text);
        return;
      }
      cleanup();
      if (reply.ok) resolve(reply.data);
      else reject(new RequestError(reply.error, reply.code));
    };
    port.onDisconnect.addListener(disconnected);
    port.onMessage.addListener(receive);
    signal?.addEventListener("abort", aborted, { once: true });
    try { port.postMessage(request); } catch (cause) { cleanup(); reject(cause); }
  });
}

export async function downloadLibraryExport(
  request: Extract<BackupTransferRequest, { type: "export" | "markdown" }>,
) {
  const port = chrome.runtime.connect({ name: BACKUP_TRANSFER_PORT });
  const chunks: string[] = [];
  try {
    const reply = await send(port, request, (text) => chunks.push(text));
    if (reply.type !== "exported") throw new Error("Backup export was incomplete.");
    const markdown = request.type === "markdown";
    downloadBlob(
      markdown ? "web-ink-annotations.md" : "web-ink-backup.jsonl",
      new Blob(chunks, { type: markdown ? "text/markdown;charset=utf-8" : "application/x-ndjson" }),
    );
    return reply.total;
  } finally { port.disconnect(); }
}

async function* archiveLines(file: File, signal?: AbortSignal): AsyncGenerator<string> {
  const reader = file.stream().pipeThrough(new TextDecoderStream("utf-8", { fatal: true })).getReader();
  let tail = "";
  try {
    for (;;) {
      signal?.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (tail + value).split("\n");
      tail = lines.pop() ?? "";
      if (tail.length > MAX_VOLUME_LINE) throw new ValidationError("Backup archive line is too large");
      for (const line of lines) {
        signal?.throwIfAborted();
        if (line.length > MAX_VOLUME_LINE) throw new ValidationError("Backup archive line is too large");
        yield line;
      }
    }
    if (tail) yield tail;
  } finally { await reader.cancel().catch(() => undefined); }
}

export async function restoreLibraryArchive(file: File, restore: RestoreMode) {
  const signal = restore.mode === "preview" ? restore.signal : undefined;
  signal?.throwIfAborted();
  const port = chrome.runtime.connect({ name: BACKUP_TRANSFER_PORT });
  const tokens: string[] = [];
  let header = true, partIndex = 0;
  let previous: string | undefined;
  try {
    // The last line must be the manifest. No write begins until it matches every part.
    for await (const line of archiveLines(file, signal)) {
      if (header) {
        header = false;
        const reply = await send(port, {
          type: "begin", mode: restore.mode, header: line,
          ...(restore.mode === "import" ? { overwrite: restore.overwrite } : {}),
        }, undefined, signal);
        if (reply.type !== "ready") throw new Error("Backup archive could not be opened.");
        continue;
      }
      if (previous !== undefined) {
        const reply = await send(port, {
          type: "part", line: previous,
          ...(restore.mode === "import" ? { previewToken: restore.tokens[partIndex] } : {}),
        }, undefined, signal);
        if (reply.type !== "part") throw new Error("Backup volume was rejected.");
        if (reply.previewToken) tokens.push(reply.previewToken);
        partIndex++;
      }
      previous = line;
    }
    if (previous === undefined || (restore.mode === "import" && partIndex !== restore.tokens.length))
      throw new ValidationError("Backup archive is incomplete or has changed since preview");
    const reply = await send(port, { type: "finish", manifest: previous }, undefined, signal);
    if (reply.type !== "finished") throw new Error("Backup archive was incomplete.");
    return { preview: reply.summary, tokens };
  } finally { port.disconnect(); }
}
