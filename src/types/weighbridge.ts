import { Timestamp } from 'firebase/firestore';

export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'OPERATOR' | 'SUPERVISOR';
export type AccountStatus = 'ACTIVE' | 'INACTIVE';
export type TenantStatus = 'ACTIVE' | 'SUSPENDED' | 'PENDING';
export type TenantPlan = 'STARTER' | 'PROFESSIONAL' | 'ENTERPRISE';

export type TransactionCategory = 'SUPPLIER' | 'CUSTOMER';
export type WeighingOrder = 'TARE_FIRST' | 'GROSS_FIRST';
export type TransactionStatus = 'PENDING' | 'COMPLETED' | 'CANCELLED';
export type WeightSource = 'WEB_SERIAL' | 'LOCAL_BRIDGE' | 'SIMULATION';
export type PaperSize = 'A4' | 'A5' | 'THERMAL_80' | 'THERMAL_58';

export type VehicleType =
  | 'Pickup'
  | 'Truk Engkel'
  | 'Truk Double'
  | 'Tronton'
  | 'Trailer'
  | 'Dump Truck'
  | 'Lainnya';

export const VEHICLE_TYPES: VehicleType[] = [
  'Pickup',
  'Truk Engkel',
  'Truk Double',
  'Tronton',
  'Trailer',
  'Dump Truck',
  'Lainnya',
];

export type ParserPreset = 'GENERIC_ST' | 'TOLEDO' | 'AVERY' | 'CAS' | 'CUSTOM';

export type NavPage =
  | 'dashboard'
  | 'first-weigh'
  | 'second-weigh'
  | 'pending'
  | 'transactions'
  | 'history'
  | 'reports'
  | 'vehicles'
  | 'drivers'
  | 'products'
  | 'suppliers'
  | 'customers'
  | 'scale-settings'
  | 'company-settings'
  | 'users'
  | 'audit-log'
  | 'backup'
  | 'profile'
  | 'platform-admin';

/** Global authenticated user profile stored at /users/{uid} */
export interface UserProfile {
  uid: string;
  fullName: string;
  username: string;
  email: string;
  phone?: string;
  role: UserRole; // Active role within active tenant (or legacy role)
  status: AccountStatus;
  isPlatformAdmin?: boolean;
  defaultTenantId?: string;
  createdAt: Timestamp | null;
  lastLoginAt?: Timestamp | null;
  updatedAt: Timestamp | null;
}

/** Membership summary stored at /users/{uid}/memberships/{tenantId} */
export interface UserMembership {
  tenantId: string;
  companyCode: string;
  companyName: string;
  shortName?: string;
  logoUrl?: string;
  role: UserRole;
  status: AccountStatus;
  joinedAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

/** Authoritative tenant member record at /tenants/{tenantId}/members/{uid} */
export interface TenantMember {
  uid: string;
  tenantId: string;
  fullName: string;
  username: string;
  email: string;
  phone?: string;
  role: UserRole;
  status: AccountStatus;
  joinedAt: Timestamp | null;
  lastLoginAt?: Timestamp | null;
  updatedAt: Timestamp | null;
}

/** Tenant company record at /tenants/{tenantId} */
export interface TenantCompany {
  id: string;
  tenantId: string;
  companyCode: string;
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
  status: TenantStatus;
  plan: TenantPlan;
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  memberCount: number;
  isLegacyMigrated?: boolean;
  registeredAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

/** Platform-wide configuration at /platform_settings/main */
export interface PlatformSettings {
  platformName: string;
  allowSelfRegistration: boolean;
  defaultPlan: TenantPlan;
  supportEmail: string;
  maintenanceMessage: string;
  updatedAt?: Timestamp | null;
  updatedBy?: string;
}

/** Time-bounded, audited support access grant at /tenants/{tenantId}/support_grants/{adminUid} */
export interface SupportGrant {
  id: string;
  tenantId: string;
  adminUid: string;
  adminEmail: string;
  grantedByUid: string;
  grantedByName: string;
  reason: string;
  isActive: boolean;
  expiresAt: Timestamp | null;
  createdAt: Timestamp | null;
}

/** Platform-level audit log at /platform_audit_logs/{logId} */
export interface PlatformAuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  action: string;
  targetTenantId?: string;
  targetCompanyName?: string;
  summary: string;
  reason?: string;
  createdAt: Timestamp | null;
}

export interface UserInvite {
  id: string;
  tenantId?: string;
  companyCode?: string;
  companyName?: string;
  email: string;
  fullName: string;
  username: string;
  phone?: string;
  role: UserRole;
  status: AccountStatus;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CompanySettings {
  tenantId?: string;
  officialName: string;
  shortName: string;
  logoUrl: string;
  address: string;
  city: string;
  province: string;
  postalCode: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  npwp: string;
  businessField: string;
  siteName: string;
  siteAddress: string;
  picName: string;
  picTitle: string;
  updatedAt?: Timestamp | null;
  updatedBy?: string;
}

export interface CompanySnapshot {
  tenantId?: string;
  companyCode?: string;
  officialName: string;
  shortName?: string;
  logoUrl?: string;
  address: string;
  city?: string;
  province?: string;
  phone: string;
  email?: string;
  siteName: string;
  siteAddress?: string;
  picName: string;
  picTitle?: string;
}

export interface Vehicle {
  id: string;
  tenantId?: string;
  plateNumber: string;
  vehicleType: VehicleType;
  ownerCompany: string;
  notes: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Driver {
  id: string;
  tenantId?: string;
  name: string;
  phone: string;
  address: string;
  identityNumber: string;
  defaultPlate: string;
  notes: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Product {
  id: string;
  tenantId?: string;
  code: string;
  name: string;
  category: string;
  notes: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Party {
  id: string;
  tenantId?: string;
  code: string;
  name: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  npwp: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface WeighingTransaction {
  id: string;
  tenantId?: string;
  internalId?: string; // "{tenantId}::{ticketNumber}"
  ticketNumber: string;
  dateKey: string; // YYYY-MM-DD (Asia/Jakarta)
  category: TransactionCategory;
  partyId?: string;
  partyCode?: string;
  partyName: string;
  vehicleId?: string;
  plateNumber: string;
  vehicleType: string;
  driverId?: string;
  driverName: string;
  driverPhone?: string;
  productId?: string;
  productName: string;
  origin?: string;
  destination?: string;
  weighingOrder: WeighingOrder;
  firstWeightKg: number;
  secondWeightKg?: number | null;
  tareWeightKg?: number | null;
  grossWeightKg?: number | null;
  netWeightKg?: number | null;
  firstWeighAt: Timestamp | null;
  secondWeighAt?: Timestamp | null;
  operator1Uid: string;
  operator1Name: string;
  operator2Uid?: string | null;
  operator2Name?: string | null;
  firstWeightSource: WeightSource;
  firstWeightRaw?: string;
  secondWeightSource?: WeightSource | null;
  secondWeightRaw?: string | null;
  status: TransactionStatus;
  printCount: number;
  notes?: string;
  cancelReason?: string | null;
  cancelledByUid?: string | null;
  cancelledByName?: string | null;
  cancelledAt?: Timestamp | null;
  correctionReason?: string | null;
  correctedByUid?: string | null;
  correctedByName?: string | null;
  correctedAt?: Timestamp | null;
  companySnapshot: CompanySnapshot;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface WeighingSettings {
  tenantId?: string;
  portName: string;
  baudRate: 2400 | 4800 | 9600 | 19200;
  dataBits: 7 | 8;
  parity: 'none' | 'even' | 'odd';
  stopBits: 1 | 2;
  flowControl: 'none' | 'hardware' | 'xonxoff';
  connectionMode: WeightSource;
  bridgeUrl: string;
  parserPreset: ParserPreset;
  parserRegex: string;
  stableToken: string;
  unstableToken: string;
  minValidWeightKg: number;
  maxValidWeightKg: number;
  defaultPaperSize: PaperSize;
  updatedAt?: Timestamp | null;
  updatedBy?: string;
}

export interface AuditLog {
  id: string;
  tenantId?: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  ticketNumber?: string;
  targetCollection?: string;
  targetId?: string;
  beforeSummary?: string;
  afterSummary?: string;
  reason?: string;
  createdAt: Timestamp | null;
}

export interface BackupLog {
  id: string;
  tenantId?: string;
  type: 'MANUAL_BACKUP' | 'SCHEDULED_BACKUP' | 'RESTORE' | 'SCHEDULE_UPDATE' | 'LEGACY_MIGRATION';
  fileName: string;
  totalRecords: number;
  scheduleEnabled?: boolean;
  scheduleIntervalHours?: number;
  performedByUid: string;
  performedByName: string;
  notes?: string;
  createdAt: Timestamp | null;
}

export interface LiveScaleReading {
  weightKg: number | null;
  isStable: boolean;
  isValid: boolean;
  rawFrame: string;
  lastReadAt: Date | null;
  source: WeightSource | null;
  errorMessage?: string | null;
}

export const APP_NAME = 'WeighTech';
export const APP_TAGLINE = 'Digital Weighbridge Solution';
export const APP_FULL_TITLE = 'WeighTech – Digital Weighbridge Solution';

export const LEGACY_TENANT_ID = 'LEA-0001';
export const LEGACY_COMPANY_NAME = 'PT. LESTARI ENERGI ABADI';

export const DEFAULT_COMPANY_LOGO = '/src/assets/images/company_logo_lea_1796819996217.jpg';
export const LOGIN_HERO_IMAGE = '/src/assets/images/login_weighbridge_hero_1796820015367.jpg';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  platformName: APP_FULL_TITLE,
  allowSelfRegistration: true,
  defaultPlan: 'PROFESSIONAL',
  supportEmail: 'support@weightech.co.id',
  maintenanceMessage: '',
};

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  officialName: 'PT. LESTARI ENERGI ABADI',
  shortName: 'LEA',
  logoUrl: DEFAULT_COMPANY_LOGO,
  address: 'Jl. Raya Industri Energi Kav. 18, Kawasan Industri Terpadu',
  city: 'Balikpapan',
  province: 'Kalimantan Timur',
  postalCode: '76114',
  phone: '(0542) 884-2100',
  whatsapp: '0811-5420-8899',
  email: 'operasional@lestarienergiabadi.co.id',
  website: 'https://www.lestarienergiabadi.co.id',
  npwp: '01.842.910.4-721.000',
  businessField: 'Pengolahan Energi, Logistik Komoditas & Bioenergi',
  siteName: 'Jembatan Timbang Utama — Site 01',
  siteAddress: 'Gerbang Logistik Utara, Area Timbangan Truk 80 Ton',
  picName: 'Ir. Hendra Kusuma, S.T.',
  picTitle: 'Kepala Operasional & Logistik',
};

export const DEFAULT_WEIGHING_SETTINGS: WeighingSettings = {
  portName: 'COM1',
  baudRate: 9600,
  dataBits: 8,
  parity: 'none',
  stopBits: 1,
  flowControl: 'none',
  connectionMode: 'WEB_SERIAL',
  bridgeUrl: 'ws://127.0.0.1:8765',
  parserPreset: 'GENERIC_ST',
  parserRegex: '(ST|US)[,\\s]+(?:GS|NT)[,\\s]+([+-]?\\d+(?:\\.\\d+)?)\\s*(?:kg|KG)?',
  stableToken: 'ST',
  unstableToken: 'US',
  minValidWeightKg: 100,
  maxValidWeightKg: 120000,
  defaultPaperSize: 'A5',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin Perusahaan',
  ADMIN: 'Admin',
  OPERATOR: 'Operator',
  SUPERVISOR: 'Supervisor',
};

export const PLAN_LABELS: Record<TenantPlan, string> = {
  STARTER: 'Starter',
  PROFESSIONAL: 'Professional',
  ENTERPRISE: 'Enterprise',
};

export const TENANT_STATUS_LABELS: Record<TenantStatus, string> = {
  ACTIVE: 'Aktif',
  SUSPENDED: 'Dinonaktifkan',
  PENDING: 'Menunggu Aktivasi',
};

export const ROLE_ALLOWED_PAGES: Record<UserRole, NavPage[]> = {
  SUPER_ADMIN: [
    'dashboard',
    'first-weigh',
    'second-weigh',
    'pending',
    'transactions',
    'history',
    'reports',
    'vehicles',
    'drivers',
    'products',
    'suppliers',
    'customers',
    'scale-settings',
    'company-settings',
    'users',
    'audit-log',
    'backup',
    'profile',
  ],
  ADMIN: [
    'dashboard',
    'pending',
    'transactions',
    'history',
    'reports',
    'vehicles',
    'drivers',
    'products',
    'suppliers',
    'customers',
    'audit-log',
    'profile',
  ],
  OPERATOR: [
    'dashboard',
    'first-weigh',
    'second-weigh',
    'pending',
    'transactions',
    'history',
    'vehicles',
    'drivers',
    'profile',
  ],
  SUPERVISOR: [
    'dashboard',
    'pending',
    'transactions',
    'history',
    'reports',
    'vehicles',
    'drivers',
    'products',
    'suppliers',
    'customers',
    'audit-log',
    'profile',
  ],
};
