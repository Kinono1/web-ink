/** Durable, versioned records. DOM nodes and viewport coordinates never enter storage. */
export const SCHEMA_VERSION = 2 as const;
// Apple AnnotationKit's light-paper highlight palette; provenance in docs/DESIGN.md.
export const COLORS = ["#facd5a", "#7cc868", "#69b0f1", "#fb5c89", "#c885da"] as const;
export type Language = "zh-CN" | "en";
export interface Settings {
  language: Language;
  defaultColor: string;
  disabledOrigins: string[];
  /** Optional for compatibility with v1 settings stored in chrome.storage.local. */
  theme?: "system" | "light" | "dark";
  reduceMotion?: boolean;
  reduceTransparency?: boolean;
}
export const DEFAULT_SETTINGS: Settings = {
  language: "zh-CN", defaultColor: COLORS[0], disabledOrigins: [], theme: "system", reduceMotion: false,
  reduceTransparency: false,
};
export interface TextTarget {
  exact: string;
  prefix: string;
  suffix: string;
  start: number;
  end: number;
  /** Reading root selector; always verified against text when resolving. */
  rootSelector: string;
  /** Stable element ID, when present, to guard against moving to another paragraph. */
  containerId?: string;
}
export interface ImageTarget {
  src: string;
  sourceCandidates: string[];
  alt: string;
  naturalWidth: number;
  naturalHeight: number;
  selector: string;
  occurrence: number;
  /** Nearby caption/paragraph is a disambiguation hint, never an ordinal-only fallback. */
  context: string;
}
export interface Point {
  x: number;
  y: number;
  pressure?: number;
}
export type ShapeKind = "rectangle" | "ellipse" | "arrow" | "pen";
export interface ImageShape {
  kind: ShapeKind;
  /** Coordinates relative to intrinsic image content, constrained to [0,1]. */
  points: Point[];
  /** Fraction of intrinsic image width, not screen pixels. */
  width: number;
}
export interface AnnotationBase {
  id: string;
  pageUrl: string;
  pageTitle: string;
  color: string;
  note: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  revision: number;
}
export interface TextAnnotation extends AnnotationBase {
  kind: "text";
  target: TextTarget;
}
export interface ImageAnnotation extends AnnotationBase {
  kind: "image";
  target: ImageTarget;
  shape: ImageShape;
}
/** Coordinates in the unrotated PDF page viewBox, normalized to [0,1]. */
export interface PdfRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface PdfTarget {
  /** SHA-256 hex of the exact PDF bytes; URL equality alone never identifies a document. */
  documentHash: string;
  fileName: string;
  sourceUrl?: string;
  pageNumber: number;
  rects: PdfRect[];
  exact: string;
  prefix: string;
  suffix: string;
}
export interface PdfTextAnnotation extends AnnotationBase {
  kind: "pdf-text";
  target: PdfTarget;
}
export interface PdfAreaAnnotation extends AnnotationBase {
  kind: "pdf-area";
  target: PdfTarget;
}
export type Annotation = | TextAnnotation
  | ImageAnnotation
  | PdfTextAnnotation
  | PdfAreaAnnotation;
export interface PageRecord {
  url: string;
  title: string;
  updatedAt: string;
  enabled?: boolean;
  /** Local webpage choice; absent on legacy pages that inherit automatic mode. */
  modeOverride?: true;
  /** Local webpage intent; false only enables the page for saving or locating. */
  manualSelectionTools?: boolean;
}
export interface PageMode {
  enabled: boolean;
  /** Effective selection tools state for webpages; absent for PDF documents. */
  selectionToolsEnabled?: boolean;
}
export interface RuntimeHealth {
  generation: string;
  version: string;
  commit: string;
  dirty: boolean;
}
export interface PdfSourceCandidate {
  url: string;
  via: "url" | "viewer" | "iframe" | "embed" | "object";
}
export type PdfContextReason = | "not-pdf"
  | "source-unknown"
  | "protected-viewer"
  | "permission-denied"
  | "local-source"
  | "unsafe-source"
  | "context-unavailable"
  | "session-unavailable";
export interface PdfTabContext {
  publisher?: "ieee";
  tabId: number;
  url?: string;
  kind: "direct" | "embedded" | "wrapper" | "local" | "unavailable";
  candidates: PdfSourceCandidate[];
  currentReader: boolean;
  handoffToken?: string;
  reason?: PdfContextReason;
}
export interface PdfHandoff {
  token: string;
  tabId: number;
  returnUrl: string;
  sourceUrl?: string;
  accessMode?: "public" | "site-session";
  allowedOrigin?: string;
  expiresAt?: number;
  readerDocumentId?: string;
  preparedToken?: string;
}
export interface PdfOpenResult {
  tabId: number;
  readerUrl: string;
  navigation: "same-tab" | "new-tab" | "current-reader";
  token?: string;
  sourceUrl?: string;
}
export interface PdfReturnResult {
  tabId: number;
  url: string;
}
export type PdfNavigationErrorCode = | "INVALID_INPUT"
  | "FORBIDDEN"
  | "PAGE_CHANGED"
  | "PDF_CHOICE_REQUIRED"
  | "PDF_SOURCE_UNAVAILABLE"
  | "STORAGE_UNAVAILABLE"
  | "CONTEXT_UNAVAILABLE"
  | "NAVIGATION_FAILED";
export interface BackupEnvelope {
  format: "web-ink";
  schemaVersion: typeof SCHEMA_VERSION;
  exportedAt: string;
  annotations: Annotation[];
  settings?: Settings;
}
export type AnchorStatus = "located" | "pending" | "unresolved" | "unsupported";
export interface AnchorState {
  id: string;
  status: AnchorStatus;
  reason?: string;
}
export type LibraryDocument = { url: string; title: string; updatedAt: string; count?: number };
export type LibraryDocumentPage = { items: LibraryDocument[]; nextOffset?: number };
export type LibraryClearResult = { annotations: number; pages: number; readingHistoryPending?: true };

export interface ImportPreview {
  added: number;
  identical: number;
  conflicts: number;
  previewToken?: string;
  total: number;
}
export interface AnnotationCursor {
  updatedAt: string;
  id: string;
}
export interface AnnotationQuery {
  pageUrl?: string;
  kind?: Annotation["kind"];
  color?: string;
  tag?: string;
  text?: string;
  cursor?: AnnotationCursor;
  /** Clamped by the service worker to 1..50. */
  limit?: number;
  /** UI-generated token. Use annotations.query.cancel to stop an obsolete scan. */
  requestId?: string;
}
export interface AnnotationPage {
  items: Annotation[];
  nextCursor?: AnnotationCursor;
  cancelled?: boolean;
}
export interface StorageStats {
  annotationCount: number;
  textCount: number;
  imageCount: number;
  pdfTextCount?: number;
  pdfAreaCount?: number;
  pageCount: number;
  /** UTF-8 JSON size of records, metadata and settings, not physical disk usage. */
  logicalBytes: number;
  backupBytes: number;
  browserUsageBytes: number | null;
  browserQuotaBytes: number | null;
  backupLimitBytes: number;
  backupRecordLimit: number;
  storageWarningBytes: number;
}
export type Result<T> = | { ok: true; data: T }
  | { ok: false; error: string; code?: string; diagnostic?: import('./ieee-contract').IeeePdfDiagnostic };
export type Request = | { type: "runtime.health" }
  | { type: "ui.open"; target: "sidebar" | "library" | "local-pdf" }
  | { type: "pdf.context.get"; tabId?: number; windowId?: number; expectedUrl?: string }
  | { type: "pdf.openCurrent"; tabId?: number; windowId?: number; expectedUrl?: string; candidateUrl?: string; accessMode?: "public" | "site-session" }
  | { type: "pdf.handoff.get"; token: string }
  | { type: "pdf.handoff.revoke"; token: string }
  | { type: "pdf.returnOriginal"; token: string }
  | { type: "pdf.annotation.focus"; id: string; hash: string; resume?: boolean }
  | { type: "pdf.cancelCurrent"; tabId?: number; windowId?: number; expectedUrl?: string }
  | { type: "pdf.prepared.claim"; token: string }
  | { type: "pdf.prepared.chunk"; token: string; index: number }
  | { type: "pdf.prepared.release"; token: string }
  | { type: "annotations.list"; pageUrl?: string }
  /** Extension UI only: read the current revision without pagination. */
  | { type: "annotations.get"; id: string }
  | {
      type: "annotations.put";
      annotation: Annotation;
      expectedRevision: number;
    }
  /** Restore a just-deleted identity through its tombstone; never use put(expectedRevision: 0). */
  | { type: "annotations.restore"; annotation: Annotation }
  | { type: "annotations.delete"; id: string; expectedRevision: number }
  | { type: "annotations.query"; query: AnnotationQuery }
  | { type: "annotations.query.cancel"; requestId: string }
  | { type: "engine.ensure"; pageUrl: string }
  | { type: "settings.get" }
  | { type: "settings.put"; settings: Settings; fields?: (keyof Settings)[]; sitePause?: { origin: string; paused: boolean } }
  | { type: "page.mode.get"; pageUrl: string }
  | { type: "page.mode.put"; pageUrl: string; enabled: boolean; selectionTools?: boolean }
  | { type: "storage.stats"; recalculate?: boolean }
  | { type: "backup.export" }
  | { type: "backup.preview"; backup: unknown; verifyCommit?: boolean }
  | { type: "backup.import"; backup: unknown; overwrite: boolean; previewToken?: string }
  | { type: "library.clear" }
  | { type: "library.clearReadingHistory" }
  | { type: "library.documents"; offset?: number }
  | { type: "library.facets"; query: AnnotationQuery; tagPrefix: string }
  | { type: "page.states"; states: AnchorState[]; pageUrl: string }
  | { type: "page.state.get"; tabId: number }
  | {
      type: "page.action";
      tabId: number;
      action: "focus" | "rebind" | "draw" | "refresh";
      id?: string;
    }
  | { type: "permissions.enable" };
export type Notification = | {
      type: "annotations.changed";
      pageUrl?: string;
      annotation?: Annotation;
      deletedId?: string;
    }
  | { type: "settings.changed" }
  | { type: "page.mode.changed"; pageUrl: string }
  | {
      type: "page.action.execute";
      action: "focus" | "rebind" | "draw" | "refresh";
      id?: string;
    };
