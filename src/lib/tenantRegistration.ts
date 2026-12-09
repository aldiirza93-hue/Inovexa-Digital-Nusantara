import { User } from 'firebase/auth';
import { doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import {
  DEFAULT_COMPANY_LOGO,
  DEFAULT_COMPANY_SETTINGS,
  DEFAULT_WEIGHING_SETTINGS,
  LEGACY_COMPANY_NAME,
  LEGACY_TENANT_ID,
  TenantCompany,
  TenantPlan,
} from '../types/weighbridge';
import { db, isPlatformAdminEmail, rememberUsernameEmail } from './firebase';
import { generateDocId, toInviteKey } from './formatters';

export interface CompanyRegistrationInput {
  officialName: string;
  shortName: string;
  logoUrl: string;
  address: string;
  city: string;
  province: string;
  postalCode: string;
  phone: string;
  email: string;
  website: string;
  npwp: string;
  businessField: string;
  ownerFullName: string;
  ownerUsername: string;
  ownerPhone: string;
  plan?: TenantPlan;
  forcedCompanyCode?: string;
}

export interface RegistrationResult {
  tenantId: string;
  companyCode: string;
  tenant: TenantCompany;
}

/**
 * Registers a brand new isolated company tenant atomically:
 * 1. Validates unique company email via /company_email_registry/{emailKey}
 * 2. Allocates sequential company code (COMP-0002, COMP-0003, ...) via /platform_sequences/tenants
 * 3. Creates /tenants/{code}, /tenants/{code}/members/{uid} (SUPER_ADMIN),
 *    /users/{uid}/memberships/{code}, /tenants/{code}/company_settings/main,
 *    /tenants/{code}/weighing_settings/scale_main, and initial audit logs.
 */
export async function registerNewCompany(
  user: User,
  input: CompanyRegistrationInput
): Promise<RegistrationResult> {
  const cleanOfficialName = input.officialName.trim().slice(0, 180);
  const cleanShortName = (input.shortName.trim() || cleanOfficialName.slice(0, 16)).slice(0, 60);
  const cleanCompanyEmail = input.email.trim().toLowerCase().slice(0, 160);
  const cleanOwnerEmail = (user.email || '').trim().toLowerCase();
  const cleanOwnerName = (input.ownerFullName.trim() || user.displayName || cleanOwnerEmail.split('@')[0] || 'Admin Perusahaan').slice(0, 120);
  const cleanOwnerUsername = (
    input.ownerUsername.trim() ||
    cleanOwnerEmail.split('@')[0] ||
    `admin_${user.uid.slice(0, 6)}`
  )
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 60);

  if (cleanOfficialName.length < 3) {
    throw new Error('Nama resmi perusahaan minimal 3 karakter.');
  }
  if (!cleanCompanyEmail || !cleanCompanyEmail.includes('@')) {
    throw new Error('Email perusahaan wajib diisi dengan format email yang valid.');
  }

  const emailKey = toInviteKey(cleanCompanyEmail);
  const registryRef = doc(db, 'company_email_registry', emailKey);
  const seqRef = doc(db, 'platform_sequences', 'tenants');
  const userRef = doc(db, 'users', user.uid);
  const plan: TenantPlan = input.plan || 'PROFESSIONAL';
  const cleanLogo = (input.logoUrl || DEFAULT_COMPANY_LOGO).slice(0, 160000);

  let allocatedCode = '';

  await runTransaction(db, async (tx) => {
    // All reads first in Firestore transaction
    const existingEmailSnap = await tx.get(registryRef);
    if (existingEmailSnap.exists()) {
      throw new Error(
        `Email perusahaan "${cleanCompanyEmail}" sudah terdaftar pada sistem (${existingEmailSnap.data().tenantId}). Gunakan email perusahaan yang berbeda untuk mencegah duplikasi.`
      );
    }

    const seqSnap = await tx.get(seqRef);
    const userSnap = await tx.get(userRef);

    let nextNumber = 2;
    if (seqSnap.exists()) {
      nextNumber = Math.max(Number(seqSnap.data().lastNumber || 1) + 1, 2);
    }

    allocatedCode = input.forcedCompanyCode
      ? input.forcedCompanyCode.trim().toUpperCase()
      : `COMP-${String(nextNumber).padStart(4, '0')}`;

    const tenantRef = doc(db, 'tenants', allocatedCode);
    const existingTenantSnap = await tx.get(tenantRef);
    if (existingTenantSnap.exists()) {
      throw new Error(`Kode perusahaan ${allocatedCode} sudah digunakan. Silakan coba lagi.`);
    }

    const nowTs = serverTimestamp();

    // Update or initialize sequence
    if (!input.forcedCompanyCode) {
      if (seqSnap.exists()) {
        tx.update(seqRef, { lastNumber: nextNumber, updatedAt: nowTs });
      } else {
        tx.set(seqRef, { lastNumber: nextNumber, updatedAt: nowTs });
      }
    }

    // Reserve company email uniquely
    tx.set(registryRef, {
      companyEmail: cleanCompanyEmail,
      tenantId: allocatedCode,
      officialName: cleanOfficialName,
      ownerUid: user.uid,
      createdAt: nowTs,
    });

    // Ensure global user profile exists
    if (!userSnap.exists()) {
      tx.set(userRef, {
        uid: user.uid,
        fullName: cleanOwnerName,
        username: cleanOwnerUsername,
        email: cleanOwnerEmail,
        phone: (input.ownerPhone || '').trim().slice(0, 30),
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        isPlatformAdmin: isPlatformAdminEmail(cleanOwnerEmail),
        defaultTenantId: allocatedCode,
        createdAt: nowTs,
        lastLoginAt: nowTs,
        updatedAt: nowTs,
      });
    } else {
      tx.update(userRef, {
        fullName: cleanOwnerName,
        username: cleanOwnerUsername,
        phone: (input.ownerPhone || '').trim().slice(0, 30),
        defaultTenantId: allocatedCode,
        lastLoginAt: nowTs,
        updatedAt: nowTs,
      });
    }

    // Create tenant root document
    tx.set(tenantRef, {
      tenantId: allocatedCode,
      companyCode: allocatedCode,
      officialName: cleanOfficialName,
      shortName: cleanShortName,
      logoUrl: cleanLogo,
      address: input.address.trim().slice(0, 300),
      city: input.city.trim().slice(0, 100),
      province: input.province.trim().slice(0, 100),
      postalCode: input.postalCode.trim().slice(0, 20),
      phone: input.phone.trim().slice(0, 40),
      email: cleanCompanyEmail,
      website: input.website.trim().slice(0, 160),
      npwp: input.npwp.trim().slice(0, 40),
      businessField: input.businessField.trim().slice(0, 160),
      status: 'ACTIVE',
      plan,
      ownerUid: user.uid,
      ownerName: cleanOwnerName,
      ownerEmail: cleanOwnerEmail,
      memberCount: 1,
      isLegacyMigrated: false,
      registeredAt: nowTs,
      updatedAt: nowTs,
    });

    // Create owner as SUPER_ADMIN in tenant members
    tx.set(doc(db, 'tenants', allocatedCode, 'members', user.uid), {
      uid: user.uid,
      tenantId: allocatedCode,
      fullName: cleanOwnerName,
      username: cleanOwnerUsername,
      email: cleanOwnerEmail,
      phone: (input.ownerPhone || '').trim().slice(0, 30),
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      joinedAt: nowTs,
      lastLoginAt: nowTs,
      updatedAt: nowTs,
    });

    // Link user membership index
    tx.set(doc(db, 'users', user.uid, 'memberships', allocatedCode), {
      tenantId: allocatedCode,
      companyCode: allocatedCode,
      companyName: cleanOfficialName,
      shortName: cleanShortName,
      logoUrl: cleanLogo,
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      joinedAt: nowTs,
      updatedAt: nowTs,
    });

    // Initialize isolated company settings
    tx.set(doc(db, 'tenants', allocatedCode, 'company_settings', 'main'), {
      tenantId: allocatedCode,
      officialName: cleanOfficialName,
      shortName: cleanShortName,
      logoUrl: cleanLogo,
      address: input.address.trim().slice(0, 300),
      city: input.city.trim().slice(0, 100),
      province: input.province.trim().slice(0, 100),
      postalCode: input.postalCode.trim().slice(0, 20),
      phone: input.phone.trim().slice(0, 40),
      whatsapp: (input.ownerPhone || input.phone).trim().slice(0, 40),
      email: cleanCompanyEmail,
      website: input.website.trim().slice(0, 160),
      npwp: input.npwp.trim().slice(0, 40),
      businessField: input.businessField.trim().slice(0, 160),
      siteName: `Jembatan Timbang Utama — ${cleanShortName}`,
      siteAddress: input.address.trim().slice(0, 300),
      picName: cleanOwnerName,
      picTitle: 'Super Admin Perusahaan',
      updatedAt: nowTs,
      updatedBy: user.uid,
    });

    // Initialize isolated scale & printer settings
    tx.set(doc(db, 'tenants', allocatedCode, 'weighing_settings', 'scale_main'), {
      ...DEFAULT_WEIGHING_SETTINGS,
      tenantId: allocatedCode,
      updatedAt: nowTs,
      updatedBy: user.uid,
    });

    // Write tenant audit log
    const tenantLogId = generateDocId('log');
    tx.set(doc(db, 'tenants', allocatedCode, 'audit_logs', tenantLogId), {
      tenantId: allocatedCode,
      actorUid: user.uid,
      actorName: cleanOwnerName,
      actorRole: 'SUPER_ADMIN',
      action: 'REGISTER_COMPANY',
      ticketNumber: '',
      targetCollection: 'tenants',
      targetId: allocatedCode,
      beforeSummary: '',
      afterSummary: `Registrasi perusahaan baru ${cleanOfficialName} (${allocatedCode})`,
      reason: 'Pendaftaran mandiri perusahaan baru',
      createdAt: nowTs,
    });

    // Write platform audit log
    const platformLogId = generateDocId('plog');
    tx.set(doc(db, 'platform_audit_logs', platformLogId), {
      actorUid: user.uid,
      actorName: cleanOwnerName,
      actorEmail: cleanOwnerEmail,
      action: 'COMPANY_REGISTERED',
      targetTenantId: allocatedCode,
      targetCompanyName: cleanOfficialName,
      summary: `Perusahaan baru "${cleanOfficialName}" (${allocatedCode}) terdaftar oleh ${cleanOwnerEmail}`,
      reason: `Paket ${plan}`,
      createdAt: nowTs,
    });
  });

  rememberUsernameEmail(cleanOwnerUsername, cleanOwnerEmail);

  const createdTenantSnap = await getDoc(doc(db, 'tenants', allocatedCode));
  const tenantData = createdTenantSnap.exists()
    ? ({ id: createdTenantSnap.id, ...(createdTenantSnap.data() as Omit<TenantCompany, 'id'>) })
    : ({
        id: allocatedCode,
        tenantId: allocatedCode,
        companyCode: allocatedCode,
        officialName: cleanOfficialName,
        shortName: cleanShortName,
        logoUrl: cleanLogo,
        address: input.address.trim(),
        city: input.city.trim(),
        province: input.province.trim(),
        postalCode: input.postalCode.trim(),
        phone: input.phone.trim(),
        email: cleanCompanyEmail,
        website: input.website.trim(),
        npwp: input.npwp.trim(),
        businessField: input.businessField.trim(),
        status: 'ACTIVE',
        plan,
        ownerUid: user.uid,
        ownerName: cleanOwnerName,
        ownerEmail: cleanOwnerEmail,
        memberCount: 1,
        registeredAt: null,
        updatedAt: null,
      } as TenantCompany);

  return {
    tenantId: allocatedCode,
    companyCode: allocatedCode,
    tenant: tenantData,
  };
}

/**
 * Ensures the legacy PT. LESTARI ENERGI ABADI tenant (LEA-0001) exists
 * and links the bootstrap Platform Super Admin as its SUPER_ADMIN without
 * deleting or overwriting any existing legacy root data.
 */
export async function ensureLegacyTenantBootstrapped(user: User): Promise<void> {
  const email = (user.email || '').trim().toLowerCase();
  if (!isPlatformAdminEmail(email)) return;

  const tenantRef = doc(db, 'tenants', LEGACY_TENANT_ID);
  const memberRef = doc(db, 'tenants', LEGACY_TENANT_ID, 'members', user.uid);
  const membershipRef = doc(db, 'users', user.uid, 'memberships', LEGACY_TENANT_ID);
  const seqRef = doc(db, 'platform_sequences', 'tenants');
  const emailKey = toInviteKey(DEFAULT_COMPANY_SETTINGS.email);
  const registryRef = doc(db, 'company_email_registry', emailKey);

  // Check if legacy root company_settings exists so we preserve PT. LEA's exact profile
  let legacyCompany = { ...DEFAULT_COMPANY_SETTINGS };
  try {
    const legacyCsSnap = await getDoc(doc(db, 'company_settings', 'main'));
    if (legacyCsSnap.exists()) {
      legacyCompany = { ...legacyCompany, ...(legacyCsSnap.data() as typeof DEFAULT_COMPANY_SETTINGS) };
    }
  } catch {
    // Fallback to default LEA settings
  }

  let legacyScale = { ...DEFAULT_WEIGHING_SETTINGS };
  try {
    const legacyWsSnap = await getDoc(doc(db, 'weighing_settings', 'scale_main'));
    if (legacyWsSnap.exists()) {
      legacyScale = { ...legacyScale, ...(legacyWsSnap.data() as typeof DEFAULT_WEIGHING_SETTINGS) };
    }
  } catch {
    // Fallback to default scale settings
  }

  const fullName = (user.displayName || email.split('@')[0] || 'Super Admin').trim().slice(0, 120);
  const username = (email.split('@')[0] || `admin_${user.uid.slice(0, 6)}`)
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 60);

  await runTransaction(db, async (tx) => {
    const [tenantSnap, memberSnap, membershipSnap, seqSnap, regSnap, csSnap, wsSnap] = await Promise.all([
      tx.get(tenantRef),
      tx.get(memberRef),
      tx.get(membershipRef),
      tx.get(seqRef),
      tx.get(registryRef),
      tx.get(doc(db, 'tenants', LEGACY_TENANT_ID, 'company_settings', 'main')),
      tx.get(doc(db, 'tenants', LEGACY_TENANT_ID, 'weighing_settings', 'scale_main')),
    ]);

    const nowTs = serverTimestamp();

    if (!seqSnap.exists()) {
      tx.set(seqRef, { lastNumber: 1, updatedAt: nowTs });
    }

    if (!tenantSnap.exists()) {
      tx.set(tenantRef, {
        tenantId: LEGACY_TENANT_ID,
        companyCode: LEGACY_TENANT_ID,
        officialName: legacyCompany.officialName || LEGACY_COMPANY_NAME,
        shortName: legacyCompany.shortName || 'LEA',
        logoUrl: legacyCompany.logoUrl || DEFAULT_COMPANY_LOGO,
        address: legacyCompany.address || '',
        city: legacyCompany.city || '',
        province: legacyCompany.province || '',
        postalCode: legacyCompany.postalCode || '',
        phone: legacyCompany.phone || '',
        email: legacyCompany.email || DEFAULT_COMPANY_SETTINGS.email,
        website: legacyCompany.website || '',
        npwp: legacyCompany.npwp || '',
        businessField: legacyCompany.businessField || '',
        status: 'ACTIVE',
        plan: 'ENTERPRISE',
        ownerUid: user.uid,
        ownerName: fullName,
        ownerEmail: email,
        memberCount: 1,
        isLegacyMigrated: false,
        registeredAt: nowTs,
        updatedAt: nowTs,
      });
    }

    if (!regSnap.exists()) {
      tx.set(registryRef, {
        companyEmail: (legacyCompany.email || DEFAULT_COMPANY_SETTINGS.email).toLowerCase(),
        tenantId: LEGACY_TENANT_ID,
        officialName: legacyCompany.officialName || LEGACY_COMPANY_NAME,
        ownerUid: user.uid,
        createdAt: nowTs,
      });
    }

    if (!memberSnap.exists()) {
      tx.set(memberRef, {
        uid: user.uid,
        tenantId: LEGACY_TENANT_ID,
        fullName,
        username,
        email,
        phone: '',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        joinedAt: nowTs,
        lastLoginAt: nowTs,
        updatedAt: nowTs,
      });
    }

    if (!membershipSnap.exists()) {
      tx.set(membershipRef, {
        tenantId: LEGACY_TENANT_ID,
        companyCode: LEGACY_TENANT_ID,
        companyName: legacyCompany.officialName || LEGACY_COMPANY_NAME,
        shortName: legacyCompany.shortName || 'LEA',
        logoUrl: legacyCompany.logoUrl || DEFAULT_COMPANY_LOGO,
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        joinedAt: nowTs,
        updatedAt: nowTs,
      });
    }

    if (!csSnap.exists()) {
      tx.set(doc(db, 'tenants', LEGACY_TENANT_ID, 'company_settings', 'main'), {
        ...legacyCompany,
        tenantId: LEGACY_TENANT_ID,
        updatedAt: nowTs,
        updatedBy: user.uid,
      });
    }

    if (!wsSnap.exists()) {
      tx.set(doc(db, 'tenants', LEGACY_TENANT_ID, 'weighing_settings', 'scale_main'), {
        ...legacyScale,
        tenantId: LEGACY_TENANT_ID,
        updatedAt: nowTs,
        updatedBy: user.uid,
      });
    }
  });
}
