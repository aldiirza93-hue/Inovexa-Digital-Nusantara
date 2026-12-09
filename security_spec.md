# Multi-Tenant Security Specification — WeighTech Digital Weighbridge Solution

## 1. Architecture & Isolation Model
- **Model**: Hierarchical Subcollection + Membership-Verified Logical Tenant Isolation on Cloud Firestore + Cloud Storage.
- **Tenant Root**: Every company's operational data lives strictly under `/tenants/{tenantId}/...`.
- **No Trust in Client `tenantId`**: Every Firestore Security Rule derives authorization from `request.auth.uid`, verifies active tenant status at `/tenants/{tenantId}`, verifies active membership at `/tenants/{tenantId}/members/{request.auth.uid}`, and enforces `request.resource.data.tenantId == tenantId` on every write.
- **Zero Cross-Tenant Enumeration**: Regular company users cannot `list` `/tenants`. They only read their own `/users/{uid}/memberships` subcollection and fetch specific `/tenants/{tenantId}` documents where they hold membership.

## 2. Role & Access Matrix

| Role / Principal | Scope | Permissions |
|---|---|---|
| **Unauthenticated** | None | Zero read/write access to any Firestore or Storage path. |
| **Platform Super Admin** | Platform-wide metadata only | Read/manage `/tenants` metadata (status, plan, memberCount), `/platform_settings`, `/platform_audit_logs`, `/company_email_registry`, and legacy migration read on root collections. **NO automatic read/write to any tenant's operational transactions, master data, or tickets** unless granted an explicit, time-bounded, audited `/tenants/{tenantId}/support_grants/{adminUid}` (`status == 'ACTIVE'` and `expiresAt > request.time`) by that company's Super Admin. |
| **Company `SUPER_ADMIN`** | Single active tenant (`tenantId`) | Full CRUD on tenant company profile, scale settings, master data, weighing transactions, backup/restore, member & invite management, and granting/revoking Platform Support Grants. Cannot alter `plan`, `tenantId`, `companyCode`, `ownerUid`, or reactivate a `SUSPENDED` company. |
| **Company `ADMIN`** | Single active tenant (`tenantId`) | Manage master data, company/scale settings, weighing transactions, backup/restore, view members and audit logs. Cannot manage members' roles or platform support grants. |
| **Company `SUPERVISOR`** | Single active tenant (`tenantId`) | Read all tenant operational data, transactions, reports, audit logs, and perform weighing/approval operations. Cannot modify settings or manage users. |
| **Company `OPERATOR`** | Single active tenant (`tenantId`) | Read tenant settings/master data/transactions, create pending first-weigh tickets, complete second-weigh tickets, and add new vehicle plates on first weigh. Cannot edit completed transactions, delete master data, or view audit logs. |

## 3. Core Invariants
1. **Default Deny**: `match /{document=**} { allow read, write: if false; }` at database root.
2. **Suspended Company Lockout**: `isTenantStaff(tenantId)` requires `get(/databases/$(database)/documents/tenants/$(tenantId)).data.status == 'ACTIVE'`. Suspending a company immediately blocks all operational reads and writes at the database layer.
3. **Tenant Path-to-Field Binding**: Every document written under `/tenants/{tenantId}/...` must have `request.resource.data.tenantId == tenantId`.
4. **Immutable Audit & Backup Trails**: `audit_logs`, `backup_logs`, and `platform_audit_logs` are append-only (`update: false`, `delete: false`).
5. **No Transaction Hard Deletes**: `weighing_transactions` cannot be deleted (`delete: false`); voiding uses status transition to `CANCELLED` with audit log.
6. **Unique Company Email**: `/company_email_registry/{emailKey}` prevents duplicate company registrations with the same company email (`create` only when doc does not exist).
7. **Non-Destructive Legacy Preservation**: Root legacy collections (`weighing_transactions`, `vehicles`, `drivers`, `products`, `suppliers`, `customers`, `company_settings`, `weighing_settings`, `ticket_sequences`, `audit_logs`, `backup_logs`) are read-only for `isPlatformAdmin() || isTenantSuperAdmin('LEA-0001')` so `LEA-0001` migration can safely back up and copy without ever deleting legacy records.

## 4. Red Team / Dirty Dozen Attack Scenarios (Must All DENY)
1. **Unauthenticated read of `/tenants/LEA-0001/weighing_transactions`** → DENY (`request.auth == null`).
2. **Cross-tenant direct document read**: Authenticated user of `LEA-0001` attempting `get` or `list` on `/tenants/COMP-0002/weighing_transactions` → DENY (no active member doc in `COMP-0002`).
3. **Cross-tenant write with spoofed `tenantId`**: User of `LEA-0001` attempting to write to `/tenants/LEA-0001/weighing_transactions/WB-20261209-0001` with `tenantId: 'COMP-0002'` → DENY (`incoming().tenantId == tenantId` fails).
4. **Suspended company operational write**: Active `SUPER_ADMIN` of `COMP-0002` attempting to create a ticket after Platform Super Admin sets `tenants/COMP-0002.status = 'SUSPENDED'` → DENY (`isTenantActive` fails).
5. **Company Super Admin self-reactivating suspended company**: `SUPER_ADMIN` of `COMP-0002` attempting to update `tenants/COMP-0002.status` from `SUSPENDED` to `ACTIVE` → DENY (`incoming().status == existing().status`).
6. **Company Super Admin tampering with plan**: `SUPER_ADMIN` attempting to upgrade `tenants/COMP-0002.plan` to `ENTERPRISE` → DENY (`incoming().plan == existing().plan`).
7. **Unauthorized role escalation**: `OPERATOR` updating `/tenants/LEA-0001/members/{ownUid}` to set `role: 'SUPER_ADMIN'` → DENY (`incoming().role == existing().role`).
8. **Unauthorized tenant membership injection**: Random authenticated user creating `/tenants/LEA-0001/members/{ownUid}` without an invite or ownership → DENY.
9. **Platform Super Admin reading tenant transactions without support grant**: Platform Super Admin querying `/tenants/COMP-0002/weighing_transactions` when not a member and no active unexpired `support_grants/{uid}` exists → DENY.
10. **Expired Support Grant abuse**: Platform Super Admin reading `/tenants/COMP-0002/weighing_transactions` after `support_grants/{uid}.expiresAt <= request.time` → DENY.
11. **Tenant enumeration**: Regular user calling `list` on `/tenants` → DENY (`allow list: if isPlatformAdmin()`).
12. **Audit log tampering / transaction deletion**: Any user (even `SUPER_ADMIN`) attempting `update`/`delete` on `audit_logs` or `delete` on `weighing_transactions` → DENY.
