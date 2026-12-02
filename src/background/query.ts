import { matchesAnnotation } from "../core/annotation-query";
import type {
  Annotation,
  AnnotationCursor,
  AnnotationPage,
  AnnotationQuery,
} from "../core/model";
import { ValidationError } from "../core/validation";
import { getDatabase } from "./database";
import { hasOnly, record, validId } from "./data/validation";

const FIRST_BATCH_SIZE = 25;
const RESIDUAL_BATCH_SIZE = 128;
const MAX_INDEXED_TAG_RECORDS = 128;
const PRE_CANCEL_TTL_MS = 5_000;
const MAX_PRE_CANCELS = 1_024;

type QueryTask = { cancelled: boolean };

/** Request IDs are only meaningful within a browser-document owner namespace. */
export class QueryTaskRegistry {
  private readonly active = new Map<string, QueryTask>();
  private readonly preCancelled = new Map<string, number>();

  start(owner: string, requestId: string): QueryTask {
    this.prune();
    const key = this.key(owner, requestId);
    this.active.get(key) && (this.active.get(key)!.cancelled = true);
    const task = { cancelled: this.preCancelled.delete(key) };
    this.active.set(key, task);
    return task;
  }

  cancel(owner: string, requestId: string): void {
    this.prune();
    const key = this.key(owner, requestId);
    const task = this.active.get(key);
    if (task) task.cancelled = true;
    else {
      this.preCancelled.set(key, Date.now() + PRE_CANCEL_TTL_MS);
      while (this.preCancelled.size > MAX_PRE_CANCELS)
        this.preCancelled.delete(
          this.preCancelled.keys().next().value as string,
        );
    }
  }

  complete(owner: string, requestId: string, task: QueryTask): void {
    const key = this.key(owner, requestId);
    if (this.active.get(key) === task) this.active.delete(key);
  }

  private key(owner: string, requestId: string): string {
    return `${owner}\u0000${requestId}`;
  }
  private prune(): void {
    const now = Date.now();
    for (const [key, expiresAt] of this.preCancelled)
      if (expiresAt <= now) this.preCancelled.delete(key);
  }
}

export function validQueryId(value: unknown, name: string): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(value))
    throw new ValidationError(`${name} is invalid`);
  return value;
}

function validCursor(value: unknown): AnnotationCursor {
  const cursor = record(value);
  if (!cursor || !hasOnly(cursor, ["updatedAt", "id"]))
    throw new ValidationError("query.cursor is invalid");
  const updatedAt = cursor.updatedAt;
  if (
    typeof updatedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(updatedAt) ||
    Number.isNaN(Date.parse(updatedAt))
  )
    throw new ValidationError("query.cursor.updatedAt is invalid");
  return { updatedAt, id: validId(cursor.id) };
}

export function validateAnnotationQuery(
  value: unknown,
  trusted: boolean,
  pageKeyForMode: (value: unknown, name: string, trusted: boolean) => string,
): AnnotationQuery {
  const query = record(value);
  if (
    !query ||
    !hasOnly(
      query,
      [],
      [
        "pageUrl",
        "kind",
        "color",
        "tag",
        "text",
        "cursor",
        "limit",
        "requestId",
      ],
    )
  )
    throw new ValidationError("query is malformed");
  const pageUrl =
    query.pageUrl === undefined
      ? undefined
      : pageKeyForMode(query.pageUrl, "query.pageUrl", trusted);
  const kind = query.kind;
  if (
    kind !== undefined &&
    kind !== "text" &&
    kind !== "image" &&
    kind !== "pdf-text" &&
    kind !== "pdf-area"
  )
    throw new ValidationError("query.kind is unsupported");
  const color =
    query.color === undefined ? undefined : String(query.color).toLowerCase();
  if (color !== undefined && !/^#[0-9a-f]{6}$/.test(color))
    throw new ValidationError("query.color is invalid");
  const tag = query.tag === undefined ? undefined : query.tag;
  if (
    tag !== undefined &&
    (typeof tag !== "string" ||
      tag.length < 1 ||
      tag.length > 64 ||
      /[\u0000-\u001F\u007F]/.test(tag))
  )
    throw new ValidationError("query.tag is invalid");
  const text = query.text === undefined ? undefined : query.text;
  if (
    text !== undefined &&
    (typeof text !== "string" ||
      text.length > 500 ||
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text))
  )
    throw new ValidationError("query.text is invalid");
  const limit = query.limit === undefined ? 25 : query.limit;
  if (!Number.isSafeInteger(limit) || (limit as number) < 1)
    throw new ValidationError("query.limit is invalid");
  return {
    ...(pageUrl === undefined ? {} : { pageUrl }),
    ...(kind === undefined ? {} : { kind }),
    ...(color === undefined ? {} : { color }),
    ...(tag === undefined ? {} : { tag }),
    ...(text === undefined ? {} : { text: text.toLocaleLowerCase() }),
    ...(query.cursor === undefined
      ? {}
      : { cursor: validCursor(query.cursor) }),
    limit: Math.min(limit as number, 50),
    ...(query.requestId === undefined
      ? {}
      : { requestId: validQueryId(query.requestId, "query.requestId") }),
  };
}

/** Keyset window on one compound index; the cursor row itself is excluded on continuation. */
function indexedSource(
  index: "[pageUrl+updatedAt+id]" | "[kind+updatedAt+id]" | "[color+updatedAt+id]",
  prefix: string,
  cursor?: AnnotationCursor,
) {
  const upper = cursor
    ? [prefix, cursor.updatedAt, cursor.id]
    : [prefix, "\uffff", "\uffff"];
  return getDatabase()
    .annotations.where(index)
    .between([prefix, "", ""], upper, true, cursor === undefined)
    .reverse();
}

function querySource(query: AnnotationQuery, cursor?: AnnotationCursor) {
  if (query.pageUrl)
    return indexedSource("[pageUrl+updatedAt+id]", query.pageUrl, cursor);
  if (query.kind)
    return indexedSource("[kind+updatedAt+id]", query.kind, cursor);
  if (query.color)
    return indexedSource("[color+updatedAt+id]", query.color, cursor);
  const annotations = getDatabase().annotations;
  return cursor
    ? annotations
        .where("[updatedAt+id]")
        .below([cursor.updatedAt, cursor.id])
        .reverse()
    : annotations.orderBy("[updatedAt+id]").reverse();
}

function needsResidualFiltering(query: AnnotationQuery): boolean {
  return Boolean(
    query.text ||
    query.tag ||
    (query.pageUrl && (query.kind || query.color)) ||
    (query.kind && query.color),
  );
}

/** Read filter options across the current document and search, independent of pagination. */
export async function readLibraryFacets(query: AnnotationQuery, tagPrefix: string) {
  const colors = new Set<string>(), tags = new Set<string>();
  const prefix = tagPrefix.toLocaleLowerCase();
  const scope = { pageUrl: query.pageUrl, kind: query.kind, text: query.text };
  await querySource(scope).each((item) => {
    if (!matchesAnnotation(item, scope)) return;
    if (!query.tag || item.tags.includes(query.tag)) colors.add(item.color);
    if (!query.color || item.color === query.color) {
      for (const tag of item.tags)
        if (tags.size < 50 && tag.toLocaleLowerCase().startsWith(prefix)) tags.add(tag);
    }
  });
  return { colors: [...colors].sort(), tags: [...tags].sort() };
}

async function readSmallTag(tag: string, task: QueryTask | undefined) {
  const db = getDatabase();
  return db.transaction("r", db.annotations, async () => {
    // A popular tag needs the ordered index. Check its size without reading
    // annotation bodies, and keep the keys and records in one snapshot.
    const keys = await db.annotations.where("tags").equals(tag)
      .limit(MAX_INDEXED_TAG_RECORDS + 1).primaryKeys();
    if (task?.cancelled || keys.length > MAX_INDEXED_TAG_RECORDS) return undefined;
    return db.annotations.bulkGet(keys);
  });
}

function descendingKey(left: AnnotationCursor, right: AnnotationCursor): number {
  return indexedDB.cmp([right.updatedAt, right.id], [left.updatedAt, left.id]);
}

function queryPage(rows: Annotation[], limit: number): AnnotationPage {
  const hasNext = rows.length > limit;
  const items = hasNext ? rows.slice(0, limit) : rows;
  const last = items.at(-1);
  return {
    items,
    ...(hasNext && last
      ? { nextCursor: { updatedAt: last.updatedAt, id: last.id } }
      : {}),
  };
}

/**
 * Retains the native getAll/toArray fast path. The initial residual batch stays
 * at 25 so an immediately cancelled request cannot read more than that batch.
 */
export async function executeAnnotationQuery(
  query: AnnotationQuery,
  owner: string,
  registry: QueryTaskRegistry,
): Promise<AnnotationPage> {
  const requestId = query.requestId;
  const task = requestId ? registry.start(owner, requestId) : undefined;
  try {
    if (task?.cancelled) return { items: [], cancelled: true };
    const limit = query.limit ?? 25;
    if (!needsResidualFiltering(query)) {
      const rows = await querySource(query, query.cursor)
        .limit(limit + 1)
        .toArray();
      if (task?.cancelled) return { items: [], cancelled: true };
      return queryPage(rows, limit);
    }
    if (query.tag) {
      const candidates = await readSmallTag(query.tag, task);
      if (task?.cancelled) return { items: [], cancelled: true };
      if (candidates) {
        const rows = candidates.filter((record): record is Annotation =>
          record !== undefined && (!query.cursor || descendingKey(record, query.cursor) > 0) &&
          matchesAnnotation(record, query));
        return queryPage(rows.sort(descendingKey), limit);
      }
    }
    const items: Annotation[] = [];
    let cursor = query.cursor;
    let batchSize = FIRST_BATCH_SIZE;
    let hasNext = false;
    while (items.length <= limit) {
      if (task?.cancelled) return { items: [], cancelled: true };
      const rows = await querySource(query, cursor).limit(batchSize).toArray();
      if (task?.cancelled) return { items: [], cancelled: true };
      if (!rows.length) break;
      for (const annotation of rows) {
        cursor = { updatedAt: annotation.updatedAt, id: annotation.id };
        if (matchesAnnotation(annotation, query)) items.push(annotation);
        if (items.length > limit) {
          hasNext = true;
          break;
        }
      }
      if (hasNext || rows.length < batchSize) break;
      batchSize = RESIDUAL_BATCH_SIZE;
    }
    return queryPage(items, limit);
  } finally {
    if (requestId && task) registry.complete(owner, requestId, task);
  }
}
