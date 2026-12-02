/**
 * Temporary local data layer (replaces Firebase).
 *
 * Firebase Authentication has been removed and Firestore has been replaced by
 * a temporary in-memory database served by the local Express backend
 * (`/api/db/*`, backed by `server/tempDb.ts`). This module keeps the same
 * exported surface (`db`, `OperationType`, `handleFirestoreError`,
 * `testConnection`) so existing code keeps working without any cloud backend.
 */

// Marker object retained for API compatibility; the temporary store needs no app instance.
export const db: { __kind: 'temp-db' } = { __kind: 'temp-db' };

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export const LOCAL_USER_ID = 'local-user';

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      // No authentication: a single local user.
      userId: LOCAL_USER_ID,
      email: null,
      emailVerified: null,
      isAnonymous: null,
      tenantId: null,
      providerInfo: [],
    },
    operationType,
    path,
  };
  console.error('Database Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    const res = await fetch('/api/db/ping');
    return res.ok;
  } catch (error) {
    if (error instanceof Error) {
      console.error('Temporary database appears offline.', error.message);
    }
    return false;
  }
}

void testConnection();
