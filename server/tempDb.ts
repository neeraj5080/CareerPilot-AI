/**
 * Temporary in-memory database.
 *
 * A lightweight, process-local store that replaces Firebase/Firestore for this
 * project. There is NO cloud backend, NO authentication, and data lives only
 * for the lifetime of the running server ("temporary"). Documents are keyed by
 * their full path, e.g. `users/local-user/profiles/main`. Collection groups are
 * derived from document paths.
 *
 * The shape mimics the small slice of Firestore semantics the app relies on:
 *   - documents stored at `/`-delimited paths inside named collections
 *   - `setDoc` / `updateDoc` (merge) / `deleteDoc`
 *   - `ownerId`-style field equality filters + `orderBy`
 *   - `createdAt` / `updatedAt` server timestamps (ISO-8601 strings)
 *   - `updateMask` partial updates + `setCreatedAt`
 */

export const SERVER_TIMESTAMP = '__TEMPDB_SERVER_TIMESTAMP__';

export type DocData = Record<string, unknown>;

interface StoredDoc {
  id: string;
  path: string;
  data: DocData;
}

export interface CommitOptions {
  isCreate?: boolean;
  updateMaskFields?: string[];
  setCreatedAt?: boolean;
}

export interface ListOptions {
  ownerId?: string;
  orderBy?: string;
  orderDir?: 'asc' | 'desc';
  limit?: number;
}

const store = new Map<string, StoredDoc>();

function nowIso(): string {
  return new Date().toISOString();
}

function clone<T>(value: T): T {
  if (value === undefined) return value;
  return JSON.parse(JSON.stringify(value)) as T;
}

function normalizePath(path: string): string {
  return path.replace(/^\/+/, '').replace(/\/+$/, '');
}

function lastSegment(path: string): string {
  const parts = normalizePath(path).split('/');
  return parts[parts.length - 1] || '';
}

function parentPath(path: string): string {
  const parts = normalizePath(path).split('/');
  parts.pop();
  return parts.join('/');
}

/** Recursively strip `undefined` values (Firestore never stores them). */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefined(v)).filter((v) => v !== undefined) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = stripUndefined(v);
    }
    return out as T;
  }
  return value;
}

/** Replace `SERVER_TIMESTAMP` sentinels (recursively) with the current time. */
function applyServerTimestamps(value: unknown, timestamp: string): unknown {
  if (value === SERVER_TIMESTAMP) return timestamp;
  if (Array.isArray(value)) return value.map((v) => applyServerTimestamps(v, timestamp));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = applyServerTimestamps(v, timestamp);
    }
    return out;
  }
  return value;
}

function publicDoc(doc: StoredDoc): DocData {
  return { id: doc.id, ...clone(doc.data) };
}

export class TempDatabase {
  /** Read a single document; returns `null` when absent. */
  getDoc(path: string): DocData | null {
    const key = normalizePath(path);
    const doc = store.get(key);
    return doc ? publicDoc(doc) : null;
  }

  /** Create or overwrite a document. */
  setDoc(path: string, data: DocData, options: { merge?: boolean } = {}): DocData {
    const key = normalizePath(path);
    const id = lastSegment(key);
    const timestamp = nowIso();
    const incoming = applyServerTimestamps(stripUndefined(clone(data)), timestamp) as DocData;

    const existing = store.get(key);
    let nextData: DocData;
    if (options.merge && existing) {
      nextData = { ...existing.data, ...incoming };
      // Preserve original createdAt on merge unless explicitly provided.
      if (incoming.createdAt === undefined && existing.data.createdAt !== undefined) {
        nextData.createdAt = existing.data.createdAt;
      }
    } else {
      nextData = { ...incoming };
      if (nextData.createdAt === undefined) nextData.createdAt = timestamp;
    }
    if (nextData.updatedAt === undefined) nextData.updatedAt = timestamp;

    const doc: StoredDoc = { id, path: key, data: stripUndefined(nextData) };
    store.set(key, doc);
    return publicDoc(doc);
  }

  /** Merge fields into an existing document (creates it if absent). */
  updateDoc(path: string, data: DocData): DocData {
    return this.setDoc(path, data, { merge: true });
  }

  /** Delete a document. */
  deleteDoc(path: string): void {
    store.delete(normalizePath(path));
  }

  /** List direct child documents of a collection path. */
  listCollection(collectionPath: string, options: ListOptions = {}): DocData[] {
    const colPath = normalizePath(collectionPath);
    const docs: StoredDoc[] = [];
    for (const doc of store.values()) {
      if (parentPath(doc.path) === colPath) docs.push(doc);
    }

    let results = docs.map((d) => publicDoc(d));

    if (options.ownerId !== undefined) {
      results = results.filter((d) => d.ownerId === options.ownerId);
    }

    const orderBy = options.orderBy;
    if (orderBy) {
      const dir = options.orderDir === 'asc' ? 1 : -1;
      results.sort((a, b) => compareValues(a[orderBy], b[orderBy]) * dir);
    }

    if (options.limit !== undefined) results = results.slice(0, options.limit);
    return results;
  }

  /**
   * Firestore-style commit used by the server persistence layer.
   * `updateMaskFields` restricts which keys are written; other keys are preserved.
   */
  commit(path: string, data: DocData, options: CommitOptions = {}): void {
    const key = normalizePath(path);
    const timestamp = nowIso();
    const incoming = applyServerTimestamps(stripUndefined(clone(data)), timestamp) as DocData;

    // Drop keys that are undefined; `commitFirestoreDocRest` never sends them.
    const existing = store.get(key);
    const baseData: DocData = existing ? { ...existing.data } : {};

    let nextData: DocData;
    if (options.updateMaskFields && options.updateMaskFields.length > 0) {
      nextData = { ...baseData };
      for (const field of options.updateMaskFields) {
        if (field in incoming) {
          nextData[field] = incoming[field];
        }
      }
    } else if (existing) {
      // Full update over existing document (merge), matching Firestore `update`.
      nextData = { ...baseData, ...incoming };
    } else {
      nextData = { ...incoming };
    }

    if (options.isCreate || options.setCreatedAt || !existing || nextData.createdAt === undefined) {
      nextData.createdAt =
        options.isCreate || options.setCreatedAt || !existing
          ? timestamp
          : (nextData.createdAt ?? existing?.data.createdAt ?? timestamp);
    }
    nextData.updatedAt = timestamp;

    store.set(key, { id: lastSegment(key), path: key, data: stripUndefined(nextData) });
  }

  /** Clear everything (useful for tests / fresh sessions). */
  clear(): void {
    store.clear();
  }

  /** Number of stored documents. */
  size(): number {
    return store.size;
  }
}

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return 1;
  if (b === undefined || b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

/** Shared singleton temporary database. */
export const tempDb = new TempDatabase();
