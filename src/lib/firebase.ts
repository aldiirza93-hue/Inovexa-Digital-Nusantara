import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { collection, doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'aldiirza93@gmail.com';
export const BOOTSTRAP_SUPER_ADMIN_EMAILS = [
  'aldiirza93@gmail.com',
  'susisusutasik@gmail.com',
] as const;

export function isBootstrapSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return (BOOTSTRAP_SUPER_ADMIN_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

export const isPlatformAdminEmail = isBootstrapSuperAdminEmail;

/** Strict tenant-scoped Firestore collection reference helper */
export function tenantCol(tenantId: string, subcollection: string) {
  if (!tenantId || !tenantId.trim()) {
    throw new Error('Tenant ID wajib tersedia untuk mengakses data perusahaan.');
  }
  return collection(db, 'tenants', tenantId, subcollection);
}

/** Strict tenant-scoped Firestore document reference helper */
export function tenantDoc(tenantId: string, subcollection: string, docId: string) {
  if (!tenantId || !tenantId.trim()) {
    throw new Error('Tenant ID wajib tersedia untuk mengakses dokumen perusahaan.');
  }
  return doc(db, 'tenants', tenantId, subcollection, docId);
}

const USERNAME_MAP_STORAGE_KEY = 'weightech_workstation_username_emails';

/** Remember username -> email mapping locally on this workstation (no public PII directory) */
export function rememberUsernameEmail(username?: string | null, email?: string | null): void {
  if (!username || !email) return;
  const cleanUser = username.trim().toLowerCase();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanUser || !cleanEmail.includes('@')) return;
  try {
    const raw = localStorage.getItem(USERNAME_MAP_STORAGE_KEY);
    const map: Record<string, string> = raw ? JSON.parse(raw) : {};
    map[cleanUser] = cleanEmail;
    localStorage.setItem(USERNAME_MAP_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function resolveCachedUsernameEmail(input: string): string | null {
  const clean = input.trim().toLowerCase();
  if (!clean) return null;
  if (clean.includes('@')) return clean;
  try {
    const raw = localStorage.getItem(USERNAME_MAP_STORAGE_KEY);
    if (!raw) return null;
    const map: Record<string, string> = JSON.parse(raw);
    return map[clean] || null;
  } catch {
    return null;
  }
}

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();
