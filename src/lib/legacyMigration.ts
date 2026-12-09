import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_COMPANY_LOGO,
  DEFAULT_COMPANY_SETTINGS,
  LEGACY_COMPANY_NAME,
  LEGACY_TENANT_ID,
  UserRole,
} from '../types/weighbridge';
import { db } from './firebase';
import { generateDocId, toInviteKey } from './formatters';

export interface LegacyDetectionSummary {
  hasLegacyData: boolean;
  isAlreadyMigrated: boolean;
  counts: {
    transactions: number;
    vehicles: number;
    drivers: number;
    products: number;
    suppliers: number;
    customers: number;
    ticketSequences: number;
    auditLogs: number;
    backupLogs: number;
    users: number;
    invites: number;
  };
  totalLegacyRecords: number;
}

export interface LegacyMigrationResult {
  backupFileName: string;
  copiedCounts: Record<string, number>;
  totalCopied: number;
  legacyPreservedIntact: boolean;
}

function serializeTimestamps(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (obj instanceof Timestamp) return { __ts: obj.toDate().toISOString() };
  if (Array.isArray(obj)) return obj.map(serializeTimestamps);
  if (typeof obj === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      out[k] = serializeTimestamps(v);
    }
    return out;
  }
  return obj;
}

/**
 * Inspects legacy root Firestore collections (read-only) to determine whether
 * historical PT. LESTARI ENERGI ABADI records exist and need safe copying into /tenants/LEA-0001.
 */
export async function detectLegacyRootData(): Promise<LegacyDetectionSummary> {
  const safeCount = async (colName: string): Promise<number> => {
    try {
      const snap = await getDocs(collection(db, colName));
      return snap.size;
    } catch {
      return 0;
    }
  };

  const [
    transactions,
    vehicles,
    drivers,
    products,
    suppliers,
    customers,
    ticketSequences,
    auditLogs,
    backupLogs,
    users,
    invites,
    leaTenantSnap,
  ] = await Promise.all([
    safeCount('weighing_transactions'),
    safeCount('vehicles'),
    safeCount('drivers'),
    safeCount('products'),
    safeCount('suppliers'),
    safeCount('customers'),
    safeCount('ticket_sequences'),
    safeCount('audit_logs'),
    safeCount('backup_logs'),
    safeCount('users'),
    safeCount('user_invites'),
    getDoc(doc(db, 'tenants', LEGACY_TENANT_ID)).catch(() => null),
  ]);

  const operationalCount =
    transactions + vehicles + drivers + products + suppliers + customers + ticketSequences;

  const isAlreadyMigrated = Boolean(leaTenantSnap?.exists() && leaTenantSnap.data()?.isLegacyMigrated === true);

  return {
    hasLegacyData: operationalCount > 0,
    isAlreadyMigrated,
    counts: {
      transactions,
      vehicles,
      drivers,
      products,
      suppliers,
      customers,
      ticketSequences,
      auditLogs,
      backupLogs,
      users,
      invites,
    },
    totalLegacyRecords: operationalCount + auditLogs + backupLogs + users + invites,
  };
}

/**
 * Non-destructive migration of all legacy PT. LESTARI ENERGI ABADI root collections
 * into /tenants/LEA-0001/...
 * - Step 1: Captures and downloads a complete pre-migration JSON backup BEFORE writing.
 * - Step 2: Copies every legacy document into /tenants/LEA-0001/... preserving IDs, tickets, and timestamps.
 * - Step 3: Links historical users into /tenants/LEA-0001/members/* and /users/{uid}/memberships/LEA-0001.
 * - NEVER deletes or modifies any document in legacy root collections.
 */
export async function runSafeLegacyMigration(actor: {
  uid: string;
  fullName: string;
  email: string;
}): Promise<LegacyMigrationResult> {
  const safeGetAll = async (colName: string) => {
    try {
      const snap = await getDocs(collection(db, colName));
      return snap.docs.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
    } catch {
      return [];
    }
  };

  const [
    companySettingsDocs,
    weighingSettingsDocs,
    vehicles,
    drivers,
    products,
    suppliers,
    customers,
    ticketSequences,
    transactions,
    readings,
    auditLogs,
    backupLogs,
    legacyUsers,
    legacyInvites,
  ] = await Promise.all([
    safeGetAll('company_settings'),
    safeGetAll('weighing_settings'),
    safeGetAll('vehicles'),
    safeGetAll('drivers'),
    safeGetAll('products'),
    safeGetAll('suppliers'),
    safeGetAll('customers'),
    safeGetAll('ticket_sequences'),
    safeGetAll('weighing_transactions'),
    safeGetAll('weighing_readings'),
    safeGetAll('audit_logs'),
    safeGetAll('backup_logs'),
    safeGetAll('users'),
    safeGetAll('user_invites'),
  ]);

  // 1. Download mandatory pre-migration backup JSON BEFORE writing anything
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const backupFileName = `PRE_MIGRATION_BACKUP_${LEGACY_TENANT_ID}_${stamp}.json`;
  const backupPayload = {
    type: 'PRE_MIGRATION_BACKUP',
    targetTenantId: LEGACY_TENANT_ID,
    companyName: LEGACY_COMPANY_NAME,
    exportedAt: new Date().toISOString(),
    exportedBy: `${actor.fullName} (${actor.email})`,
    note: 'Arsip otomatis sebelum migrasi non-destruktif ke struktur multi-tenant /tenants/LEA-0001',
    legacyCollections: serializeTimestamps({
      company_settings: companySettingsDocs,
      weighing_settings: weighingSettingsDocs,
      vehicles,
      drivers,
      products,
      suppliers,
      customers,
      ticket_sequences: ticketSequences,
      weighing_transactions: transactions,
      weighing_readings: readings,
      audit_logs: auditLogs,
      backup_logs: backupLogs,
      users: legacyUsers,
      user_invites: legacyInvites,
    }),
  };

  if (typeof document !== 'undefined') {
    const blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = backupFileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // 2. Prepare non-destructive copy operations into /tenants/LEA-0001/...
  const ops: { path: string[]; data: Record<string, unknown> }[] = [];
  const copiedCounts: Record<string, number> = {};

  const primaryCs = companySettingsDocs.find((d) => d.id === 'main')?.data || DEFAULT_COMPANY_SETTINGS;
  const leaOfficialName = String(primaryCs.officialName || LEGACY_COMPANY_NAME);
  const leaShortName = String(primaryCs.shortName || 'LEA');
  const leaLogoUrl = String(primaryCs.logoUrl || DEFAULT_COMPANY_LOGO);

  // Copy company_settings & weighing_settings
  companySettingsDocs.forEach((d) => {
    if (d.id === 'main') {
      ops.push({
        path: ['tenants', LEGACY_TENANT_ID, 'company_settings', 'main'],
        data: { ...d.data, tenantId: LEGACY_TENANT_ID, updatedAt: serverTimestamp() },
      });
      copiedCounts.company_settings = (copiedCounts.company_settings || 0) + 1;
    }
  });

  weighingSettingsDocs.forEach((d) => {
    if (d.id === 'scale_main') {
      ops.push({
        path: ['tenants', LEGACY_TENANT_ID, 'weighing_settings', 'scale_main'],
        data: { ...d.data, tenantId: LEGACY_TENANT_ID, updatedAt: serverTimestamp() },
      });
      copiedCounts.weighing_settings = (copiedCounts.weighing_settings || 0) + 1;
    }
  });

  // Helper for master & operational collections
  const queueCollection = (
    colName: string,
    items: { id: string; data: Record<string, unknown> }[],
    transform?: (id: string, data: Record<string, unknown>) => Record<string, unknown>
  ) => {
    items.forEach((item) => {
      const transformed = transform ? transform(item.id, item.data) : { ...item.data };
      ops.push({
        path: ['tenants', LEGACY_TENANT_ID, colName, item.id],
        data: {
          ...transformed,
          tenantId: LEGACY_TENANT_ID,
        },
      });
    });
    copiedCounts[colName] = items.length;
  };

  queueCollection('vehicles', vehicles);
  queueCollection('drivers', drivers);
  queueCollection('products', products);
  queueCollection('suppliers', suppliers);
  queueCollection('customers', customers);
  queueCollection('ticket_sequences', ticketSequences, (id, d) => ({
    ...d,
    dateKey: String(d.dateKey || id),
    lastNumber: Number(d.lastNumber || 1),
  }));
  queueCollection('weighing_transactions', transactions, (id, d) => {
    const ticketNum = String(d.ticketNumber || id);
    const snap = (d.companySnapshot as Record<string, unknown>) || {};
    return {
      ...d,
      ticketNumber: ticketNum,
      internalId: `${LEGACY_TENANT_ID}::${ticketNum}`,
      companySnapshot: {
        ...snap,
        tenantId: LEGACY_TENANT_ID,
        companyCode: LEGACY_TENANT_ID,
        officialName: String(snap.officialName || leaOfficialName),
      },
    };
  });
  queueCollection('weighing_readings', readings);

  // Copy historical users into /tenants/LEA-0001/members/* + /users/{uid}/memberships/LEA-0001
  let linkedUsers = 0;
  for (const u of legacyUsers) {
    const uid = String(u.data.uid || u.id);
    const email = String(u.data.email || '').trim().toLowerCase();
    if (!uid || !email) continue;
    const role = (['SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'SUPERVISOR'].includes(String(u.data.role))
      ? u.data.role
      : 'OPERATOR') as UserRole;
    const status = u.data.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';

    ops.push({
      path: ['tenants', LEGACY_TENANT_ID, 'members', uid],
      data: {
        uid,
        tenantId: LEGACY_TENANT_ID,
        fullName: String(u.data.fullName || email.split('@')[0]).slice(0, 120),
        username: String(u.data.username || email.split('@')[0]).slice(0, 60),
        email,
        phone: String(u.data.phone || ''),
        role,
        status,
        joinedAt: u.data.createdAt || serverTimestamp(),
        lastLoginAt: u.data.lastLoginAt || null,
        updatedAt: serverTimestamp(),
      },
    });
    ops.push({
      path: ['users', uid, 'memberships', LEGACY_TENANT_ID],
      data: {
        tenantId: LEGACY_TENANT_ID,
        companyCode: LEGACY_TENANT_ID,
        companyName: leaOfficialName,
        shortName: leaShortName,
        logoUrl: leaLogoUrl,
        role,
        status,
        joinedAt: u.data.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
    linkedUsers++;
  }
  copiedCounts.members = linkedUsers;

  // Copy legacy invites
  let copiedInvites = 0;
  for (const inv of legacyInvites) {
    const emailKey = toInviteKey(String(inv.data.email || inv.id));
    if (!emailKey || !emailKey.includes('@')) continue;
    const role = (['SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'SUPERVISOR'].includes(String(inv.data.role))
      ? inv.data.role
      : 'OPERATOR') as UserRole;

    ops.push({
      path: ['tenants', LEGACY_TENANT_ID, 'invites', emailKey],
      data: {
        tenantId: LEGACY_TENANT_ID,
        companyCode: LEGACY_TENANT_ID,
        companyName: leaOfficialName,
        email: emailKey,
        fullName: String(inv.data.fullName || emailKey.split('@')[0]).slice(0, 120),
        username: String(inv.data.username || emailKey.split('@')[0]).slice(0, 60),
        role,
        status: 'ACTIVE',
        createdBy: actor.uid,
        createdAt: inv.data.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
    ops.push({
      path: ['pending_invites', emailKey, 'tenants', LEGACY_TENANT_ID],
      data: {
        tenantId: LEGACY_TENANT_ID,
        companyCode: LEGACY_TENANT_ID,
        companyName: leaOfficialName,
        shortName: leaShortName,
        logoUrl: leaLogoUrl,
        email: emailKey,
        role,
        createdAt: inv.data.createdAt || serverTimestamp(),
      },
    });
    copiedInvites++;
  }
  copiedCounts.invites = copiedInvites;

  // Commit in chunks of 350 (Firestore limit 500)
  for (let i = 0; i < ops.length; i += 350) {
    const chunk = ops.slice(i, i + 350);
    const batch = writeBatch(db);
    for (const op of chunk) {
      batch.set(doc(db, op.path[0], ...op.path.slice(1)), op.data, { merge: true });
    }
    await batch.commit();
  }

  // Mark LEA-0001 tenant metadata as migrated and refresh member count
  await updateDoc(doc(db, 'tenants', LEGACY_TENANT_ID), {
    isLegacyMigrated: true,
    memberCount: Math.max(linkedUsers, 1),
    officialName: leaOfficialName,
    shortName: leaShortName,
    logoUrl: leaLogoUrl,
    updatedAt: serverTimestamp(),
  });

  const totalCopied = Object.values(copiedCounts).reduce((sum, n) => sum + n, 0);

  // Write migration records into tenant backup_logs, tenant audit_logs, and platform_audit_logs
  const bkpLogId = generateDocId('mig');
  await setDoc(doc(db, 'tenants', LEGACY_TENANT_ID, 'backup_logs', bkpLogId), {
    tenantId: LEGACY_TENANT_ID,
    type: 'LEGACY_MIGRATION',
    fileName: backupFileName,
    totalRecords: totalCopied,
    performedByUid: actor.uid,
    performedByName: actor.fullName.slice(0, 120),
    notes: `Migrasi non-destruktif dari koleksi root ke /tenants/${LEGACY_TENANT_ID} (${transactions.length} transaksi, ${linkedUsers} user). Data root lama tetap utuh.`,
    createdAt: serverTimestamp(),
  });

  const auditLogId = generateDocId('log');
  await setDoc(doc(db, 'tenants', LEGACY_TENANT_ID, 'audit_logs', auditLogId), {
    tenantId: LEGACY_TENANT_ID,
    actorUid: actor.uid,
    actorName: actor.fullName.slice(0, 120),
    actorRole: 'SUPER_ADMIN',
    action: 'LEGACY_MIGRATION',
    ticketNumber: '',
    targetCollection: 'tenants',
    targetId: LEGACY_TENANT_ID,
    beforeSummary: 'Koleksi root legacy PT. LESTARI ENERGI ABADI',
    afterSummary: `Berhasil menyalin ${totalCopied} dokumen ke /tenants/${LEGACY_TENANT_ID} tanpa menghapus data lama (backup: ${backupFileName})`,
    reason: 'Migrasi aman ke arsitektur Multi-Tenant',
    createdAt: serverTimestamp(),
  });

  const platformLogId = generateDocId('plog');
  await setDoc(doc(db, 'platform_audit_logs', platformLogId), {
    actorUid: actor.uid,
    actorName: actor.fullName.slice(0, 120),
    actorEmail: actor.email,
    action: 'LEGACY_MIGRATION_COMPLETED',
    targetTenantId: LEGACY_TENANT_ID,
    targetCompanyName: leaOfficialName,
    summary: `Migrasi aman ${LEGACY_TENANT_ID} selesai (${totalCopied} dokumen disalin, data lama tetap dipertahankan).`,
    reason: `Backup pra-migrasi: ${backupFileName}`,
    createdAt: serverTimestamp(),
  });

  return {
    backupFileName,
    copiedCounts,
    totalCopied,
    legacyPreservedIntact: true,
  };
}
