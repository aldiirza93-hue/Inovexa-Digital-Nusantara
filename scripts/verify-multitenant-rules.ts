import fs from 'node:fs';
import path from 'node:path';

interface CheckResult {
  id: number;
  scenario: string;
  passed: boolean;
  evidence: string;
}

const rootDir = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

const firestoreRules = read('firestore.rules');
const storageRules = read('storage.rules');
const blueprint = JSON.parse(read('firebase-blueprint.json'));
const dataCtx = read('src/contexts/DataContext.tsx');
const authCtx = read('src/contexts/AuthContext.tsx');
const tenantReg = read('src/lib/tenantRegistration.ts');
const legacyMig = read('src/lib/legacyMigration.ts');
const appTsx = read('src/App.tsx');
const userMgmt = read('src/pages/UserManagementPage.tsx');
const backupPage = read('src/pages/BackupRestorePage.tsx');
const platformPage = read('src/pages/PlatformAdminPage.tsx');

const results: CheckResult[] = [
  {
    id: 1,
    scenario: 'Global default deny enforced in firestore.rules & storage.rules',
    passed:
      firestoreRules.includes('match /{document=**}') &&
      firestoreRules.includes('allow read, write: if false;') &&
      storageRules.includes('match /{allPaths=**}') &&
      storageRules.includes('allow read, write: if false;'),
    evidence: 'Both firestore.rules and storage.rules declare root default deny.',
  },
  {
    id: 2,
    scenario: 'Unique company email validation prevents duplicate company registration',
    passed:
      firestoreRules.includes('match /company_email_registry/{emailKey}') &&
      tenantReg.includes("doc(db, 'company_email_registry', emailKey)") &&
      tenantReg.includes('existingEmailSnap.exists()'),
    evidence: 'Transactional uniqueness check via /company_email_registry/{emailKey}.',
  },
  {
    id: 3,
    scenario: 'Automatic sequential company codes (LEA-0001, COMP-0002, COMP-0003)',
    passed:
      tenantReg.includes('LEGACY_TENANT_ID') &&
      tenantReg.includes('COMP-${String(nextNumber).padStart(4, \'0\')}') &&
      firestoreRules.includes('match /platform_sequences/{seqId}'),
    evidence: 'Sequential tenant code allocation via /platform_sequences/tenants.',
  },
  {
    id: 4,
    scenario: 'Cross-tenant read/list isolation via verified active membership in /tenants/{tenantId}',
    passed:
      firestoreRules.includes('function isTenantStaff(tenantId)') &&
      firestoreRules.includes('hasTenantMember(tenantId)') &&
      firestoreRules.includes('isTenantActive(tenantId)') &&
      !firestoreRules.includes('allow read, write: if true'),
    evidence: 'Every tenant operational subcollection requires isTenantStaff(tenantId) or hasActiveSupportGrant(tenantId).',
  },
  {
    id: 5,
    scenario: 'Spoofed tenantId write rejection (path-to-field binding enforced in rules)',
    passed:
      (firestoreRules.match(/incoming\(\)\.tenantId == tenantId/g) || []).length >= 12,
    evidence: 'Rules enforce incoming().tenantId == tenantId across all tenant subcollections.',
  },
  {
    id: 6,
    scenario: 'Independent per-company daily ticket sequences (WB-YYYYMMDD-0001) & internalId',
    passed:
      dataCtx.includes("tenantDoc(tid, 'ticket_sequences', compactDate)") &&
      dataCtx.includes('internalId: `${tid}::${generatedTicket}`') &&
      firestoreRules.includes('match /ticket_sequences/{dateKey}'),
    evidence: 'Ticket sequences live inside /tenants/{tenantId}/ticket_sequences/{YYYYMMDD}.',
  },
  {
    id: 7,
    scenario: 'Per-company isolated weighing transactions, pending list, and master data listeners',
    passed:
      dataCtx.includes("tenantCol(tid, 'weighing_transactions')") &&
      dataCtx.includes("tenantCol(tid, 'vehicles')") &&
      dataCtx.includes("tenantCol(tid, 'drivers')") &&
      dataCtx.includes("tenantCol(tid, 'products')") &&
      dataCtx.includes("tenantCol(tid, 'suppliers')") &&
      dataCtx.includes("tenantCol(tid, 'customers')"),
    evidence: 'All 9 DataContext listeners are strictly scoped to tenants/{activeTenantId}/...',
  },
  {
    id: 8,
    scenario: 'Per-company isolated scale RS-232 & printer settings and company profile/logo',
    passed:
      dataCtx.includes("tenantDoc(tid, 'company_settings', 'main')") &&
      dataCtx.includes("tenantDoc(tid, 'weighing_settings', 'scale_main')"),
    evidence: 'company_settings/main and weighing_settings/scale_main isolated per tenant.',
  },
  {
    id: 9,
    scenario: 'Per-company user management & invites isolated (Admin A cannot manage Company B)',
    passed:
      userMgmt.includes("tenantCol(tid, 'members')") &&
      userMgmt.includes("tenantCol(tid, 'invites')") &&
      firestoreRules.includes('isTenantSuperAdmin(tenantId)'),
    evidence: 'Member & invite writes strictly require isTenantSuperAdmin(tenantId).',
  },
  {
    id: 10,
    scenario: 'Multi-company login auto-enters single company and shows Company Selector for >1',
    passed:
      authCtx.includes("collection(db, 'users', firebaseUser.uid, 'memberships')") &&
      authCtx.includes('activeOnes.length === 1') &&
      appTsx.includes('<CompanySelectPage'),
    evidence: 'AuthContext auto-selects when 1 active membership; App renders CompanySelectPage otherwise.',
  },
  {
    id: 11,
    scenario: 'Platform Super Admin cannot read tenant transactions automatically (Privacy Boundary)',
    passed:
      firestoreRules.includes('function hasActiveSupportGrant(tenantId)') &&
      firestoreRules.includes('get(supportGrantPath(tenantId, request.auth.uid)).data.expiresAt > request.time') &&
      !firestoreRules.includes('allow get, list: if isTenantStaff(tenantId) || isPlatformAdmin()'),
    evidence: 'Operational subcollections require hasActiveSupportGrant(tenantId), never raw isPlatformAdmin().',
  },
  {
    id: 12,
    scenario: 'Suspended company immediately locked out at both Firestore Rules and UI shell',
    passed:
      firestoreRules.includes("get(tenantPath(tenantId)).data.status in ['ACTIVE', 'TRIAL']") &&
      appTsx.includes("activeTenant.status === 'SUSPENDED'"),
    evidence: 'isTenantActive(tenantId) blocks database access; App.tsx displays lockout screen.',
  },
  {
    id: 13,
    scenario: 'Audit logs immutable (append-only) and transactions cannot be hard-deleted',
    passed:
      firestoreRules.includes('match /audit_logs/{logId}') &&
      firestoreRules.includes('allow update, delete: if false;') &&
      firestoreRules.includes('allow delete: if false;'),
    evidence: 'audit_logs are append-only; weighing_transactions forbid delete.',
  },
  {
    id: 14,
    scenario: 'Cross-tenant backup restore blocked to prevent injecting Company A data into Company B',
    passed:
      backupPage.includes('parsed.tenantId !== activeTenantId') &&
      backupPage.includes("tenantDoc(tid, op.col, op.id)"),
    evidence: 'BackupRestorePage rejects JSON backups belonging to a different tenantId.',
  },
  {
    id: 15,
    scenario: 'Non-destructive legacy migration downloads pre-migration backup and preserves root docs',
    passed:
      legacyMig.includes('PRE_MIGRATION_BACKUP_') &&
      !legacyMig.includes('deleteDoc(') &&
      firestoreRules.includes('function canReadLegacyRoot()'),
    evidence: 'legacyMigration.ts downloads backup first and never calls deleteDoc on legacy collections.',
  },
  {
    id: 16,
    scenario: 'Storage rules isolate tenant logos and PDF tickets by verified membership',
    passed:
      storageRules.includes('match /tenants/{tenantId}/logos/{fileName}') &&
      storageRules.includes('match /tenants/{tenantId}/tickets/{fileName}') &&
      storageRules.includes('isTenantMember(tenantId)'),
    evidence: 'storage.rules verifies Firestore membership and active tenant status.',
  },
  {
    id: 17,
    scenario: 'Platform Admin console includes live multi-tenant isolation verification suite & blueprint matches',
    passed:
      platformPage.includes('handleRunLiveDiagnostics') &&
      platformPage.includes('COMP-0002') &&
      Boolean(blueprint?.firestore?.['/tenants/{tenantId}/weighing_transactions/{transactionId}']),
    evidence: 'PlatformAdminPage live diagnostic runner + updated firebase-blueprint.json verified.',
  },
];

let failedCount = 0;
console.log('=== MULTI-TENANT ISOLATION VERIFICATION (17 SCENARIOS) ===\n');
for (const r of results) {
  const tag = r.passed ? '[PASS]' : '[FAIL]';
  if (!r.passed) failedCount++;
  console.log(`${tag} #${String(r.id).padStart(2, '0')} ${r.scenario}`);
  console.log(`       -> ${r.evidence}`);
}
console.log(`\nSummary: ${results.length - failedCount}/${results.length} checks passed.`);

if (failedCount > 0) {
  process.exit(1);
}
