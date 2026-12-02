import { tempDb, type CommitOptions, type DocData } from './tempDb.ts';

/**
 * Persistence layer (formerly Firestore REST).
 *
 * The `idToken` parameter is retained for call-site compatibility but is no
 * longer used: authentication has been removed and all data lives in the
 * shared temporary in-memory database (`server/tempDb.ts`).
 */

function cleanPath(path: string): string {
  return path.replace(/^\/+/, '').replace(/\/+$/, '');
}

export async function getFirestoreDocRest<T = Record<string, unknown>>(
  _idToken: string,
  relativePath: string
): Promise<T | null> {
  const doc = tempDb.getDoc(cleanPath(relativePath));
  return (doc as T | null) ?? null;
}

export async function listFirestoreDocsRest<T = Record<string, unknown>>(
  _idToken: string,
  collectionPath: string,
  pageSize = 30
): Promise<T[]> {
  const docs = tempDb.listCollection(cleanPath(collectionPath), { limit: pageSize });
  return docs as T[];
}

export async function commitFirestoreDocRest(
  _idToken: string,
  relativePath: string,
  data: Record<string, unknown>,
  options: CommitOptions
): Promise<void> {
  const payload: DocData = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) payload[k] = v;
  }
  tempDb.commit(cleanPath(relativePath), payload, options);
}

export { tempDb };
