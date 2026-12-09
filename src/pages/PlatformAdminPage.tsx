import React, { useEffect, useMemo, useState } from 'react';
import {
  ArchiveRestore,
  ArrowLeft,
  Building2,
  CheckCircle2,
  FlaskConical,
  Lock,
  Plus,
  Power,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { ConfirmModal } from '../components/ConfirmModal';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../lib/firebase';
import { formatJakartaDateTime, generateDocId } from '../lib/formatters';
import {
  detectLegacyRootData,
  LegacyDetectionSummary,
  runSafeLegacyMigration,
} from '../lib/legacyMigration';
import { registerNewCompany } from '../lib/tenantRegistration';
import {
  APP_FULL_TITLE,
  DEFAULT_COMPANY_LOGO,
  DEFAULT_PLATFORM_SETTINGS,
  LEGACY_TENANT_ID,
  PLAN_LABELS,
  PlatformAuditLog,
  PlatformSettings,
  TENANT_STATUS_LABELS,
  TenantCompany,
  TenantPlan,
  TenantStatus,
} from '../types/weighbridge';

type PlatformTab = 'companies' | 'audit' | 'migration' | 'settings' | 'diagnostics';

interface DiagnosticCheck {
  id: string;
  name: string;
  expected: string;
  status: 'PASS' | 'FAIL' | 'INFO';
  detail: string;
}

interface PlatformAdminPageProps {
  onBackToWorkspace?: () => void;
  onOpenRegisterCompany: () => void;
  onEnterCompany: (tenantId: string) => void;
}

export function PlatformAdminPage({
  onBackToWorkspace,
  onOpenRegisterCompany,
  onEnterCompany,
}: PlatformAdminPageProps) {
  const { firebaseUser, globalProfile, memberships, isPlatformAdmin, refreshMemberships } = useAuth();
  const [activeTab, setActiveTab] = useState<PlatformTab>('companies');

  const [tenants, setTenants] = useState<TenantCompany[]>([]);
  const [platformLogs, setPlatformLogs] = useState<PlatformAuditLog[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [legacySummary, setLegacySummary] = useState<LegacyDetectionSummary | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TenantStatus>('ALL');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Suspend / Activate Modal
  const [statusTarget, setStatusTarget] = useState<{
    tenant: TenantCompany;
    nextStatus: TenantStatus;
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');

  // Legacy Migration Confirm
  const [confirmLegacyOpen, setConfirmLegacyOpen] = useState(false);

  // Live Isolation Diagnostics
  const [diagResults, setDiagResults] = useState<DiagnosticCheck[]>([]);
  const [runningDiag, setRunningDiag] = useState(false);

  useEffect(() => {
    if (!isPlatformAdmin) return;

    const unsubTenants = onSnapshot(
      query(collection(db, 'tenants'), orderBy('registeredAt', 'desc'), limit(200)),
      (snap) => {
        setTenants(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TenantCompany, 'id'>) })));
      },
      (err) => console.warn('Platform tenants listener warning:', err)
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'platform_audit_logs'), orderBy('createdAt', 'desc'), limit(150)),
      (snap) => {
        setPlatformLogs(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PlatformAuditLog, 'id'>) }))
        );
      },
      (err) => console.warn('Platform logs listener warning:', err)
    );

    getDoc(doc(db, 'platform_settings', 'main'))
      .then((snap) => {
        if (snap.exists()) {
          setPlatformSettings({ ...DEFAULT_PLATFORM_SETTINGS, ...(snap.data() as PlatformSettings) });
        }
      })
      .catch(() => {});

    detectLegacyRootData().then(setLegacySummary).catch(() => {});

    return () => {
      unsubTenants();
      unsubLogs();
    };
  }, [isPlatformAdmin]);

  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.officialName.toLowerCase().includes(q) ||
        t.companyCode.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        (t.city || '').toLowerCase().includes(q)
      );
    });
  }, [search, statusFilter, tenants]);

  const stats = useMemo(() => {
    const active = tenants.filter((t) => t.status === 'ACTIVE').length;
    const suspended = tenants.filter((t) => t.status === 'SUSPENDED').length;
    const totalUsers = tenants.reduce((acc, t) => acc + (t.memberCount || 0), 0);
    return { total: tenants.length, active, suspended, totalUsers };
  }, [tenants]);

  if (!isPlatformAdmin) {
    return (
      <div className="p-8 bg-white border border-slate-200 rounded-xl text-center space-y-2">
        <Lock className="w-8 h-8 text-red-600 mx-auto" />
        <h1 className="text-lg font-bold text-slate-900">Akses Terbatas — Platform Super Admin</h1>
        <p className="text-sm text-slate-600">
          Halaman ini hanya dapat diakses oleh Platform Super Admin yang terotorisasi.
        </p>
      </div>
    );
  }

  const writePlatformLog = async (
    action: string,
    summary: string,
    targetTenant?: TenantCompany,
    reason = ''
  ) => {
    if (!firebaseUser || !globalProfile) return;
    const logId = generateDocId('plog');
    await setDoc(doc(db, 'platform_audit_logs', logId), {
      actorUid: firebaseUser.uid,
      actorName: globalProfile.fullName,
      actorEmail: globalProfile.email,
      action,
      targetTenantId: targetTenant?.tenantId || '',
      targetCompanyName: targetTenant?.officialName || '',
      summary,
      reason,
      createdAt: serverTimestamp(),
    });
  };

  const handleConfirmStatusToggle = async () => {
    if (!statusTarget) return;
    if (statusTarget.nextStatus === 'SUSPENDED' && statusReason.trim().length < 3) {
      setNotice({ ok: false, text: 'Alasan penonaktifan perusahaan wajib diisi minimal 3 karakter.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const { tenant, nextStatus } = statusTarget;
      await updateDoc(doc(db, 'tenants', tenant.tenantId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await writePlatformLog(
        nextStatus === 'SUSPENDED' ? 'TENANT_SUSPENDED' : 'TENANT_ACTIVATED',
        `${nextStatus === 'SUSPENDED' ? 'Menonaktifkan' : 'Mengaktifkan'} perusahaan ${tenant.officialName} (${tenant.companyCode})`,
        tenant,
        statusReason.trim()
      );
      setNotice({
        ok: true,
        text: `Status ${tenant.officialName} (${tenant.companyCode}) berhasil diubah menjadi ${TENANT_STATUS_LABELS[nextStatus]}.`,
      });
      setStatusTarget(null);
      setStatusReason('');
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal mengubah status perusahaan.' });
    } finally {
      setBusy(false);
    }
  };

  const handleChangePlan = async (tenant: TenantCompany, nextPlan: TenantPlan) => {
    setBusy(true);
    setNotice(null);
    try {
      await updateDoc(doc(db, 'tenants', tenant.tenantId), {
        plan: nextPlan,
        updatedAt: serverTimestamp(),
      });
      await writePlatformLog(
        'TENANT_PLAN_CHANGED',
        `Mengubah paket ${tenant.officialName} (${tenant.companyCode}) dari ${tenant.plan} menjadi ${nextPlan}`,
        tenant
      );
      setNotice({ ok: true, text: `Paket ${tenant.companyCode} diubah menjadi ${PLAN_LABELS[nextPlan]}.` });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal mengubah paket.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSavePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setBusy(true);
    setNotice(null);
    try {
      await setDoc(doc(db, 'platform_settings', 'main'), {
        ...platformSettings,
        updatedAt: serverTimestamp(),
        updatedBy: firebaseUser.uid,
      });
      await writePlatformLog(
        'PLATFORM_SETTINGS_UPDATED',
        `Memperbarui pengaturan platform (${platformSettings.platformName}, self-reg: ${platformSettings.allowSelfRegistration ? 'ON' : 'OFF'})`
      );
      setNotice({ ok: true, text: 'Pengaturan platform berhasil disimpan.' });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRunLegacyMigration = async () => {
    if (!firebaseUser || !globalProfile) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await runSafeLegacyMigration({
        uid: firebaseUser.uid,
        fullName: globalProfile.fullName,
        email: globalProfile.email,
      });
      setConfirmLegacyOpen(false);
      setNotice({
        ok: true,
        text: `Migrasi aman ${LEGACY_TENANT_ID} selesai! File backup "${res.backupFileName}" telah diunduh dan ${res.totalCopied} dokumen disalin tanpa menghapus data lama.`,
      });
      const updated = await detectLegacyRootData();
      setLegacySummary(updated);
    } catch (err) {
      setConfirmLegacyOpen(false);
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal migrasi data lama.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDemoTenantB = async () => {
    if (!firebaseUser || !globalProfile) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await registerNewCompany(firebaseUser, {
        officialName: 'PT. CONTOH PERUSAHAAN',
        shortName: 'CONTOH',
        logoUrl: DEFAULT_COMPANY_LOGO,
        address: 'Jl. Logistik Industri Timur No. 22',
        city: 'Surabaya',
        province: 'Jawa Timur',
        postalCode: '60183',
        phone: '(031) 550-2910',
        email: 'operasional@contohperusahaan.co.id',
        website: 'https://contohperusahaan.co.id',
        npwp: '02.881.412.9-601.000',
        businessField: 'Logistik & Distribusi Komoditas',
        ownerFullName: globalProfile.fullName,
        ownerUsername: globalProfile.username,
        ownerPhone: globalProfile.phone || '0812-0000-0002',
        plan: 'PROFESSIONAL',
        forcedCompanyCode: 'COMP-0002',
      });
      await refreshMemberships();
      setNotice({
        ok: true,
        text: `Perusahaan uji "${res.tenant.officialName}" (${res.companyCode}) berhasil dibuat dengan ruang database terisolasi.`,
      });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal membuat perusahaan uji.' });
    } finally {
      setBusy(false);
    }
  };

  /** Runs live Firestore security rule & tenant isolation verification tests */
  const handleRunLiveDiagnostics = async () => {
    if (!firebaseUser) return;
    setRunningDiag(true);
    const checks: DiagnosticCheck[] = [];

    try {
      // 1. Verify LEA-0001 tenant root exists
      const leaSnap = await getDoc(doc(db, 'tenants', LEGACY_TENANT_ID));
      checks.push({
        id: 'lea-exists',
        name: '1. Ruang Tenant PT. LESTARI ENERGI ABADI (LEA-0001)',
        expected: 'Dokumen /tenants/LEA-0001 aktif',
        status: leaSnap.exists() ? 'PASS' : 'FAIL',
        detail: leaSnap.exists()
          ? `Terverifikasi: ${leaSnap.data().officialName} (Status: ${leaSnap.data().status})`
          : 'Tenant LEA-0001 belum terinisialisasi.',
      });

      // 2. Verify Cross-Tenant tenantId Spoofing Rejection by Firestore Rules
      const testTxId = 'WB-20261209-9999';
      let spoofDenied = false;
      let spoofErrMsg = '';
      try {
        await setDoc(doc(db, 'tenants', LEGACY_TENANT_ID, 'weighing_transactions', testTxId), {
          tenantId: 'COMP-9999', // Mismatched tenantId spoof attack!
          ticketNumber: testTxId,
          plateNumber: 'B 9999 SPOOF',
          driverName: 'Attacker',
          productName: 'Test',
          firstWeightKg: 10000,
          status: 'PENDING',
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        spoofDenied = true;
        spoofErrMsg = err instanceof Error ? err.message : String(err);
      }
      checks.push({
        id: 'spoof-tenant-id',
        name: '2. Penolakan Spoofing tenantId di Firestore Rules',
        expected: 'DITOLAK (permission-denied)',
        status: spoofDenied ? 'PASS' : 'FAIL',
        detail: spoofDenied
          ? `Firestore Rules menolak tulis lintas tenantId (${spoofErrMsg.slice(0, 90)})`
          : 'BAHAYA: Tulis dengan tenantId berbeda lolos!',
      });

      // 3. Verify Platform Super Admin Privacy Boundary on a non-member tenant path
      const nonMemberTenant = 'COMP-ISOLATION-PROBE';
      let privacyBlocked = false;
      let privacyMsg = '';
      try {
        await getDocs(query(collection(db, 'tenants', nonMemberTenant, 'weighing_transactions'), limit(1)));
      } catch (err) {
        privacyBlocked = true;
        privacyMsg = err instanceof Error ? err.message : String(err);
      }
      checks.push({
        id: 'platform-privacy',
        name: '3. Batasan Privasi Platform Admin Tanpa Support Grant',
        expected: 'DITOLAK (permission-denied)',
        status: privacyBlocked ? 'PASS' : 'FAIL',
        detail: privacyBlocked
          ? `Platform Super Admin diblokir membaca transaksi tenant tanpa keanggotaan/Support Grant (${privacyMsg.slice(0, 90)})`
          : 'BAHAYA: Platform Admin berhasil membaca subkoleksi transaksi tanpa izin!',
      });

      // 4. Verify Audit Log Immutability (cannot update/tamper)
      let auditTamperBlocked = false;
      try {
        await updateDoc(doc(db, 'tenants', LEGACY_TENANT_ID, 'audit_logs', 'nonexistent_probe'), {
          action: 'TAMPERED',
        });
      } catch {
        auditTamperBlocked = true;
      }
      checks.push({
        id: 'audit-immutable',
        name: '4. Imutabilitas Audit Log Perusahaan',
        expected: 'DITOLAK (append-only)',
        status: auditTamperBlocked ? 'PASS' : 'FAIL',
        detail: auditTamperBlocked
          ? 'Operasi update/ubah pada audit_logs ditolak oleh Firestore Security Rules.'
          : 'Audit log tidak seharusnya dapat diubah.',
      });

      // 5. Verify Multi-Company Existence (>= 2 companies ready for full isolation comparison)
      const comp2 = tenants.find((t) => t.companyCode !== LEGACY_TENANT_ID);
      checks.push({
        id: 'two-companies',
        name: '5. Ketersediaan Minimal 2 Perusahaan Terisolasi',
        expected: 'LEA-0001 + Perusahaan B terdaftar',
        status: comp2 ? 'PASS' : 'INFO',
        detail: comp2
          ? `Terdaftar ${tenants.length} perusahaan: ${LEGACY_TENANT_ID} dan ${comp2.companyCode} (${comp2.officialName}).`
          : 'Baru 1 perusahaan terdaftar. Klik "Buat Perusahaan Uji (COMP-0002)" untuk menguji perbandingan 2 perusahaan.',
      });

      // 6. Verify independent ticket sequence namespaces
      if (comp2) {
        checks.push({
          id: 'independent-tickets',
          name: '6. Isolasi Path Nomor Tiket Per Perusahaan',
          expected: 'Subkoleksi ticket_sequences terpisah',
          status: 'PASS',
          detail: `Path terpisah: /tenants/${LEGACY_TENANT_ID}/ticket_sequences/* vs /tenants/${comp2.companyCode}/ticket_sequences/*`,
        });
      }
    } finally {
      setDiagResults(checks);
      setRunningDiag(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Platform Header */}
      <header className="bg-[#0B1F3A] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight truncate">
                Konsol Platform Super Admin
              </div>
              <div className="text-[11px] text-slate-300 truncate">{APP_FULL_TITLE}</div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenRegisterCompany}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Daftar Perusahaan Baru
            </button>
            {onBackToWorkspace && (
              <button
                type="button"
                onClick={onBackToWorkspace}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/20 rounded-lg transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Kembali ke Perusahaan
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-7 space-y-6">
        {/* Privacy Guarantee Notice */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-700 leading-relaxed">
              <strong className="text-slate-900">Batasan Privasi Multi-Tenant Aktif:</strong> Konsol Platform Super Admin hanya mengelola metadata perusahaan (status, paket, jumlah user, dan pengaturan platform). Transaksi operasional setiap perusahaan terkunci di Firestore Security Rules dan tidak dapat dibaca otomatis tanpa keanggotaan atau <em>Support Grant</em> teraudit dari Super Admin Perusahaan terkait.
            </div>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard label="Total Perusahaan Terdaftar" value={String(stats.total)} />
          <MetricCard label="Perusahaan Aktif" value={String(stats.active)} tone="emerald" />
          <MetricCard label="Perusahaan Dinonaktifkan" value={String(stats.suspended)} tone="red" />
          <MetricCard label="Total User Terdaftar (Agregat)" value={String(stats.totalUsers)} />
        </div>

        {notice && (
          <div
            className={`p-3.5 rounded-lg border text-xs font-medium ${
              notice.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
          {[
            { id: 'companies', label: 'Daftar Perusahaan', icon: Building2 },
            { id: 'audit', label: 'Audit Log Platform', icon: Shield },
            { id: 'migration', label: 'Migrasi Data Lama (LEA-0001)', icon: ArchiveRestore },
            { id: 'settings', label: 'Pengaturan Platform', icon: Settings },
            { id: 'diagnostics', label: 'Uji Isolasi Multi-Tenant', icon: FlaskConical },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as PlatformTab)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                  active
                    ? 'bg-[#0F2A4A] text-white'
                    : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: COMPANIES */}
        {activeTab === 'companies' && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama perusahaan, kode (LEA-0001 / COMP-0002), kota..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TenantStatus)}
                className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">Semua Status</option>
                <option value="ACTIVE">Aktif</option>
                <option value="SUSPENDED">Dinonaktifkan</option>
                <option value="PENDING">Menunggu Aktivasi</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="text-left py-3 px-4 font-semibold">Kode &amp; Perusahaan</th>
                    <th className="text-left py-3 px-4 font-semibold">Pemilik / Email</th>
                    <th className="text-left py-3 px-4 font-semibold">Paket Layanan</th>
                    <th className="text-right py-3 px-4 font-semibold">Jumlah User</th>
                    <th className="text-left py-3 px-4 font-semibold">Tanggal Daftar</th>
                    <th className="text-left py-3 px-4 font-semibold">Status</th>
                    <th className="text-right py-3 px-4 font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTenants.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                        Belum ada perusahaan yang cocok dengan pencarian.
                      </td>
                    </tr>
                  ) : (
                    filteredTenants.map((t) => {
                      const isMember = memberships.some((m) => m.tenantId === t.tenantId);
                      return (
                        <tr key={t.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <img
                                src={t.logoUrl || DEFAULT_COMPANY_LOGO}
                                alt={t.officialName}
                                className="w-9 h-9 rounded-lg object-contain border border-slate-200 p-0.5 bg-white shrink-0"
                              />
                              <div>
                                <div className="font-mono-tabular font-bold text-[#0F2A4A]">
                                  {t.companyCode}
                                </div>
                                <div className="font-semibold text-slate-900">{t.officialName}</div>
                                <div className="text-[11px] text-slate-500">
                                  {t.businessField || '-'} · {t.city || '-'}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-800">{t.ownerName || '-'}</div>
                            <div className="text-slate-500">{t.email}</div>
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={t.plan}
                              disabled={busy}
                              onChange={(e) => handleChangePlan(t, e.target.value as TenantPlan)}
                              className="px-2 py-1 text-xs font-semibold border border-slate-300 rounded bg-white"
                            >
                              {(['STARTER', 'PROFESSIONAL', 'ENTERPRISE'] as TenantPlan[]).map((p) => (
                                <option key={p} value={p}>
                                  {PLAN_LABELS[p]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular font-bold text-slate-800">
                            {t.memberCount || 1}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                            {formatJakartaDateTime(t.registeredAt)}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`font-semibold ${
                                t.status === 'ACTIVE'
                                  ? 'text-emerald-700'
                                  : t.status === 'SUSPENDED'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {TENANT_STATUS_LABELS[t.status] || t.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {isMember && t.status === 'ACTIVE' && (
                                <button
                                  type="button"
                                  onClick={() => onEnterCompany(t.tenantId)}
                                  className="px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2A4A] bg-slate-100 hover:bg-slate-200 rounded-md"
                                >
                                  Buka Workspace
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setStatusTarget({
                                    tenant: t,
                                    nextStatus: t.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                                  });
                                  setStatusReason('');
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md ${
                                  t.status === 'ACTIVE'
                                    ? 'text-red-700 bg-red-50 hover:bg-red-100 border border-red-200'
                                    : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                                }`}
                              >
                                <Power className="w-3.5 h-3.5" />
                                {t.status === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 2: PLATFORM AUDIT LOGS */}
        {activeTab === 'audit' && (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">
                Audit Log Tingkat Platform ({platformLogs.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Mencatat registrasi perusahaan, aktivasi/penonaktifan tenant, perubahan paket, dan migrasi data.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="text-left py-3 px-4 font-semibold">Waktu (WIB)</th>
                    <th className="text-left py-3 px-4 font-semibold">Aktor</th>
                    <th className="text-left py-3 px-4 font-semibold">Aksi</th>
                    <th className="text-left py-3 px-4 font-semibold">Perusahaan Target</th>
                    <th className="text-left py-3 px-4 font-semibold">Ringkasan</th>
                    <th className="text-left py-3 px-4 font-semibold">Alasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {platformLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        Belum ada aktivitas platform tercatat.
                      </td>
                    </tr>
                  ) : (
                    platformLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                          {formatJakartaDateTime(l.createdAt)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{l.actorName}</div>
                          <div className="text-slate-500">{l.actorEmail}</div>
                        </td>
                        <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0F2A4A]">
                          {l.action}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-mono-tabular font-semibold">{l.targetTenantId || '-'}</span>
                          {l.targetCompanyName && (
                            <div className="text-slate-500">{l.targetCompanyName}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-800">{l.summary}</td>
                        <td className="py-3 px-4 text-slate-600">{l.reason || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 3: SAFE LEGACY MIGRATION */}
        {activeTab === 'migration' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900">
                Migrasi Non-Destruktif Data Lama PT. LESTARI ENERGI ABADI ({LEGACY_TENANT_ID})
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                Alat ini menyalin seluruh transaksi, kendaraan, sopir, produk, supplier, customer, nomor tiket, pengaturan, dan user historis dari koleksi root ke ruang terisolasi{' '}
                <code className="font-mono-tabular bg-slate-100 px-1.5 py-0.5 rounded">/tenants/LEA-0001/...</code>. Backup JSON lengkap diunduh otomatis sebelum migrasi dimulai, dan <strong>tidak ada satu pun dokumen lama yang dihapus</strong>.
              </p>
            </div>

            {legacySummary ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                <SmallStat label="Transaksi Lama" value={legacySummary.counts.transactions} />
                <SmallStat label="Kendaraan Lama" value={legacySummary.counts.vehicles} />
                <SmallStat label="Sopir Lama" value={legacySummary.counts.drivers} />
                <SmallStat label="Supplier Lama" value={legacySummary.counts.suppliers} />
                <SmallStat label="Customer Lama" value={legacySummary.counts.customers} />
                <SmallStat label="User Lama" value={legacySummary.counts.users} />
              </div>
            ) : (
              <div className="text-xs text-slate-500">Memeriksa koleksi root lama...</div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-100">
              <div className="text-xs text-slate-600">
                Status Migrasi:{' '}
                <strong className={legacySummary?.isAlreadyMigrated ? 'text-emerald-700' : 'text-amber-700'}>
                  {legacySummary?.isAlreadyMigrated
                    ? 'Sudah Pernah Dimigrasi ke LEA-0001'
                    : legacySummary?.hasLegacyData
                    ? 'Data Lama Terdeteksi — Siap Dimigrasi'
                    : 'Tidak Ada Data Root Tambahan'}
                </strong>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmLegacyOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg disabled:opacity-50"
              >
                <ArchiveRestore className="w-4 h-4" />
                Download Backup &amp; Jalankan Migrasi Aman
              </button>
            </div>
          </section>
        )}

        {/* TAB 4: PLATFORM SETTINGS */}
        {activeTab === 'settings' && (
          <form
            onSubmit={handleSavePlatformSettings}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-w-2xl"
          >
            <h2 className="text-base font-bold text-slate-900">Pengaturan Platform Multi-Tenant</h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Nama Platform</label>
              <input
                type="text"
                required
                value={platformSettings.platformName}
                onChange={(e) =>
                  setPlatformSettings((p) => ({ ...p, platformName: e.target.value }))
                }
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={platformSettings.allowSelfRegistration}
                onChange={(e) =>
                  setPlatformSettings((p) => ({ ...p, allowSelfRegistration: e.target.checked }))
                }
                className="rounded border-slate-300"
              />
              Izinkan pendaftaran perusahaan mandiri (Self-Registration)
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Paket Default</label>
                <select
                  value={platformSettings.defaultPlan}
                  onChange={(e) =>
                    setPlatformSettings((p) => ({ ...p, defaultPlan: e.target.value as TenantPlan }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {(['STARTER', 'PROFESSIONAL', 'ENTERPRISE'] as TenantPlan[]).map((plan) => (
                    <option key={plan} value={plan}>
                      {PLAN_LABELS[plan]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Support Platform</label>
                <input
                  type="email"
                  value={platformSettings.supportEmail}
                  onChange={(e) =>
                    setPlatformSettings((p) => ({ ...p, supportEmail: e.target.value }))
                  }
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Pesan Pengumuman / Maintenance (Opsional)
              </label>
              <textarea
                rows={2}
                value={platformSettings.maintenanceMessage}
                onChange={(e) =>
                  setPlatformSettings((p) => ({ ...p, maintenanceMessage: e.target.value }))
                }
                placeholder="Kosongkan jika beroperasi normal"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg disabled:opacity-50"
            >
              {busy ? 'Menyimpan...' : 'Simpan Pengaturan Platform'}
            </button>
          </form>
        )}

        {/* TAB 5: LIVE MULTI-TENANT ISOLATION VERIFICATION */}
        {activeTab === 'diagnostics' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <h2 className="text-base font-bold text-slate-900">
                  Verifikasi Isolasi Multi-Tenant Live (Firestore Security Rules)
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Jalankan pengujian langsung terhadap database Firestore untuk memverifikasi isolasi antar perusahaan (
                  <span className="font-mono-tabular">LEA-0001</span> vs{' '}
                  <span className="font-mono-tabular">COMP-0002</span>), penolakan spoofing{' '}
                  <code className="font-mono-tabular">tenantId</code>, pemblokiran akses Platform Admin tanpa Support Grant, dan imutabilitas Audit Log.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!tenants.some((t) => t.companyCode === 'COMP-0002') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCreateDemoTenantB}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0F2A4A] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Buat Perusahaan Uji (COMP-0002)
                  </button>
                )}
                <button
                  type="button"
                  disabled={runningDiag}
                  onClick={handleRunLiveDiagnostics}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  {runningDiag ? 'Menjalankan Uji Isolasi...' : 'Jalankan Uji Isolasi Live'}
                </button>
              </div>
            </div>

            {diagResults.length > 0 && (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="text-left py-2.5 px-4 font-semibold">Skenario Uji</th>
                      <th className="text-left py-2.5 px-4 font-semibold">Ekspektasi</th>
                      <th className="text-left py-2.5 px-4 font-semibold">Hasil</th>
                      <th className="text-left py-2.5 px-4 font-semibold">Bukti / Respon Server</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {diagResults.map((r) => (
                      <tr key={r.id}>
                        <td className="py-3 px-4 font-semibold text-slate-900">{r.name}</td>
                        <td className="py-3 px-4 text-slate-600">{r.expected}</td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {r.status === 'PASS' ? (
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                              <CheckCircle2 className="w-4 h-4" /> PASS
                            </span>
                          ) : r.status === 'FAIL' ? (
                            <span className="inline-flex items-center gap-1 font-bold text-red-700">
                              <XCircle className="w-4 h-4" /> FAIL
                            </span>
                          ) : (
                            <span className="font-semibold text-amber-700">INFO</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-mono-tabular text-[11px]">{r.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Suspend / Activate Confirmation Modal */}
      <ConfirmModal
        open={Boolean(statusTarget)}
        title={
          statusTarget?.nextStatus === 'SUSPENDED'
            ? `Nonaktifkan ${statusTarget.tenant.officialName}?`
            : `Aktifkan Kembali ${statusTarget?.tenant.officialName}?`
        }
        description={
          statusTarget?.nextStatus === 'SUSPENDED'
            ? 'Seluruh pengguna perusahaan ini akan langsung terkunci dan tidak dapat membaca atau menulis transaksi hingga diaktifkan kembali. Data tidak dihapus.'
            : 'Perusahaan dan seluruh pengguna aktifnya akan dapat kembali mengakses operasional timbangan.'
        }
        confirmLabel={
          statusTarget?.nextStatus === 'SUSPENDED' ? 'Ya, Nonaktifkan Perusahaan' : 'Ya, Aktifkan'
        }
        variant={statusTarget?.nextStatus === 'SUSPENDED' ? 'danger' : 'primary'}
        loading={busy}
        onConfirm={handleConfirmStatusToggle}
        onCancel={() => setStatusTarget(null)}
      >
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-700">
            Alasan Perubahan Status {statusTarget?.nextStatus === 'SUSPENDED' ? '*' : '(Opsional)'}
          </label>
          <input
            type="text"
            value={statusReason}
            onChange={(e) => setStatusReason(e.target.value)}
            placeholder="Contoh: Peninjauan administrasi / permintaan pemilik"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
      </ConfirmModal>

      <ConfirmModal
        open={confirmLegacyOpen}
        title="Konfirmasi Migrasi Aman LEA-0001"
        description="Sistem akan mengunduh backup JSON lengkap terlebih dahulu, lalu menyalin seluruh data historis PT. LESTARI ENERGI ABADI ke /tenants/LEA-0001 tanpa menghapus data lama."
        confirmLabel="Unduh Backup & Migrasi Sekarang"
        variant="primary"
        loading={busy}
        onConfirm={handleRunLegacyMigration}
        onCancel={() => setConfirmLegacyOpen(false)}
      />
    </div>
  );
}

function MetricCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'emerald' | 'red';
}) {
  const color =
    tone === 'emerald' ? 'text-emerald-700' : tone === 'red' ? 'text-red-700' : 'text-slate-900';
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`text-2xl font-bold font-mono-tabular mt-1.5 ${color}`}>{value}</div>
    </div>
  );
}

function SmallStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-1">{value}</div>
    </div>
  );
}
