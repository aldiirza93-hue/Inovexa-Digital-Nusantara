import React, { useEffect, useState } from 'react';
import {
  Clock,
  Edit2,
  KeyRound,
  Plus,
  Power,
  Shield,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { db, handleFirestoreError, OperationType, tenantCol, tenantDoc } from '../lib/firebase';
import { formatJakartaDateTime, toInviteKey } from '../lib/formatters';
import {
  AccountStatus,
  ROLE_LABELS,
  SupportGrant,
  TenantMember,
  UserInvite,
  UserRole,
} from '../types/weighbridge';

const ROLES: UserRole[] = ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'OPERATOR'];

export function UserManagementPage() {
  const { profile, activeTenantId, activeTenant, requestPasswordReset } = useAuth();
  const { companySettings, logAudit } = useData();

  const [members, setMembers] = useState<TenantMember[]>([]);
  const [invites, setInvites] = useState<UserInvite[]>([]);
  const [supportGrants, setSupportGrants] = useState<SupportGrant[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Create Invite / Pre-registered Company User Modal
  const [addOpen, setAddOpen] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('OPERATOR');

  // Edit Existing Member Modal
  const [editingMember, setEditingMember] = useState<TenantMember | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('OPERATOR');
  const [editStatus, setEditStatus] = useState<AccountStatus>('ACTIVE');

  // Audited Platform Support Grant Modal
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantAdminUid, setGrantAdminUid] = useState('');
  const [grantAdminEmail, setGrantAdminEmail] = useState('');
  const [grantHours, setGrantHours] = useState(24);
  const [grantReason, setGrantReason] = useState('');

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!activeTenantId) {
      setMembers([]);
      setInvites([]);
      setSupportGrants([]);
      return;
    }
    const tid = activeTenantId;

    const unsubMembers = onSnapshot(
      query(tenantCol(tid, 'members'), orderBy('joinedAt', 'desc'), limit(200)),
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as TenantMember));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `tenants/${tid}/members`)
    );

    const unsubInvites = onSnapshot(
      query(tenantCol(tid, 'invites'), orderBy('createdAt', 'desc'), limit(200)),
      (snap) => {
        setInvites(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserInvite, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `tenants/${tid}/invites`)
    );

    const unsubGrants = onSnapshot(
      query(tenantCol(tid, 'support_grants'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setSupportGrants(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportGrant, 'id'>) }))
        );
      },
      () => {
        // Non-super-admin roles don't list support grants
      }
    );

    return () => {
      unsubMembers();
      unsubInvites();
      unsubGrants();
    };
  }, [activeTenantId]);

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeTenantId || !activeTenant) return;
    setSaving(true);
    setNotice(null);
    try {
      const cleanEmail = newEmail.trim().toLowerCase();
      if (!cleanEmail.includes('@')) throw new Error('Alamat email tidak valid.');
      const key = toInviteKey(cleanEmail);
      const nowTs = serverTimestamp();

      // 1. Authoritative invite inside tenant
      await setDoc(tenantDoc(activeTenantId, 'invites', key), {
        tenantId: activeTenantId,
        companyCode: activeTenant.companyCode,
        companyName: companySettings.officialName,
        email: cleanEmail.slice(0, 160),
        fullName: newFullName.trim().slice(0, 120),
        username: newUsername.trim().slice(0, 60),
        phone: newPhone.trim().slice(0, 30),
        role: newRole,
        status: 'ACTIVE',
        createdBy: profile.uid,
        createdAt: nowTs,
        updatedAt: nowTs,
      });

      // 2. Mirror to pending_invites/{emailKey}/tenants/{tenantId} so user discovers invite upon login
      await setDoc(doc(db, 'pending_invites', key, 'tenants', activeTenantId), {
        tenantId: activeTenantId,
        companyCode: activeTenant.companyCode,
        companyName: companySettings.officialName,
        shortName: companySettings.shortName,
        logoUrl: companySettings.logoUrl,
        email: cleanEmail.slice(0, 160),
        role: newRole,
        createdAt: nowTs,
      });

      await logAudit({
        action: 'USER_MANAGEMENT',
        targetCollection: 'invites',
        targetId: key,
        afterSummary: `Mengundang ${cleanEmail} ke ${activeTenant.companyCode} dengan role ${newRole}`,
      });

      setAddOpen(false);
      setNewFullName('');
      setNewUsername('');
      setNewEmail('');
      setNewPhone('');
      setNewRole('OPERATOR');
      setNotice({
        ok: true,
        text: `Undangan untuk ${cleanEmail} (${ROLE_LABELS[newRole]}) berhasil disimpan. Saat pengguna login menggunakan email tersebut, akun langsung terhubung ke ${companySettings.officialName}.`,
      });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal mendaftarkan user.' });
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (m: TenantMember) => {
    setEditingMember(m);
    setEditFullName(m.fullName);
    setEditUsername(m.username);
    setEditRole(m.role);
    setEditStatus(m.status);
  };

  const handleSaveMemberEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember || !activeTenantId) return;
    setSaving(true);
    setNotice(null);
    try {
      await updateDoc(tenantDoc(activeTenantId, 'members', editingMember.uid), {
        tenantId: activeTenantId,
        fullName: editFullName.trim().slice(0, 120),
        username: editUsername.trim().slice(0, 60),
        role: editRole,
        status: editStatus,
        updatedAt: serverTimestamp(),
      });

      // Sync user's membership summary card
      await updateDoc(doc(db, 'users', editingMember.uid, 'memberships', activeTenantId), {
        role: editRole,
        status: editStatus,
        updatedAt: serverTimestamp(),
      }).catch(() => {});

      await logAudit({
        action: 'USER_MANAGEMENT',
        targetCollection: 'members',
        targetId: editingMember.uid,
        beforeSummary: `Role: ${editingMember.role}, Status: ${editingMember.status}`,
        afterSummary: `Role: ${editRole}, Status: ${editStatus}, Nama: ${editFullName}`,
      });
      setEditingMember(null);
      setNotice({ ok: true, text: `Perubahan akun ${editingMember.email} berhasil disimpan.` });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal memperbarui akun.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMemberStatus = async (m: TenantMember) => {
    if (!activeTenantId) return;
    if (m.uid === profile?.uid) {
      setNotice({ ok: false, text: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
      return;
    }
    const nextStatus: AccountStatus = m.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await updateDoc(tenantDoc(activeTenantId, 'members', m.uid), {
        tenantId: activeTenantId,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', m.uid, 'memberships', activeTenantId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      await logAudit({
        action: 'USER_MANAGEMENT',
        targetCollection: 'members',
        targetId: m.uid,
        beforeSummary: `Status: ${m.status}`,
        afterSummary: `Status: ${nextStatus} (${m.email})`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tenants/${activeTenantId}/members/${m.uid}`);
    }
  };

  const handleResetPassword = async (email: string) => {
    setNotice(null);
    try {
      await requestPasswordReset(email);
      setNotice({ ok: true, text: `Email reset password telah dikirim ke ${email}.` });
    } catch (err) {
      setNotice({
        ok: false,
        text: `Reset password email memerlukan akun Email/Password aktif di Firebase Auth (${err instanceof Error ? err.message : 'info'}). Untuk akun Google, kata sandi dikelola melalui Akun Google.`,
      });
    }
  };

  const handleDeleteInvite = async (inv: UserInvite) => {
    if (!activeTenantId) return;
    try {
      await deleteDoc(tenantDoc(activeTenantId, 'invites', inv.id));
      await deleteDoc(doc(db, 'pending_invites', inv.id, 'tenants', activeTenantId)).catch(() => {});
      await logAudit({
        action: 'USER_MANAGEMENT',
        targetCollection: 'invites',
        targetId: inv.id,
        afterSummary: `Menghapus undangan akun ${inv.email}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `tenants/${activeTenantId}/invites/${inv.id}`);
    }
  };

  const handleCreateSupportGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeTenantId) return;
    if (grantReason.trim().length < 5) {
      setNotice({ ok: false, text: 'Alasan pemberian akses bantuan wajib diisi minimal 5 karakter.' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const targetUid = grantAdminUid.trim();
      if (!targetUid) throw new Error('UID Platform Super Admin wajib diisi.');
      const expiresAt = Timestamp.fromMillis(Date.now() + grantHours * 3600 * 1000);
      await setDoc(tenantDoc(activeTenantId, 'support_grants', targetUid), {
        tenantId: activeTenantId,
        adminUid: targetUid,
        adminEmail: grantAdminEmail.trim().toLowerCase(),
        grantedByUid: profile.uid,
        grantedByName: profile.fullName,
        reason: grantReason.trim().slice(0, 400),
        isActive: true,
        expiresAt,
        createdAt: serverTimestamp(),
      });
      await logAudit({
        action: 'SUPPORT_GRANT',
        targetCollection: 'support_grants',
        targetId: targetUid,
        afterSummary: `Memberikan izin bantuan teraudit selama ${grantHours} jam kepada ${grantAdminEmail || targetUid}`,
        reason: grantReason.trim(),
      });
      setGrantOpen(false);
      setGrantAdminUid('');
      setGrantAdminEmail('');
      setGrantReason('');
      setNotice({
        ok: true,
        text: `Izin akses bantuan sementara (${grantHours} jam) telah diberikan dan tercatat di Audit Log.`,
      });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal membuat izin bantuan.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeGrant = async (g: SupportGrant) => {
    if (!activeTenantId || !profile) return;
    try {
      await updateDoc(tenantDoc(activeTenantId, 'support_grants', g.id), {
        tenantId: activeTenantId,
        adminUid: g.adminUid,
        grantedByUid: profile.uid,
        isActive: false,
        reason: g.reason,
        expiresAt: g.expiresAt || Timestamp.now(),
      });
      await logAudit({
        action: 'SUPPORT_GRANT',
        targetCollection: 'support_grants',
        targetId: g.id,
        afterSummary: `Mencabut izin akses bantuan untuk ${g.adminEmail || g.adminUid}`,
      });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal mencabut izin.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Manajemen User Perusahaan</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Kelola akun operator, admin, supervisor, dan super admin khusus untuk{' '}
            <strong className="text-slate-700">{companySettings.officialName}</strong>{' '}
            <span className="font-mono-tabular">({activeTenant?.companyCode})</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Tambah User Perusahaan
        </button>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-lg border text-xs font-medium ${
            notice.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Active Company Members */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Anggota Terdaftar Perusahaan ({members.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Hanya pengguna di bawah ini yang dapat mengakses data dan transaksi milik perusahaan ini.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="text-left py-3 px-4 font-semibold">Nama Lengkap</th>
                <th className="text-left py-3 px-4 font-semibold">Username / Email</th>
                <th className="text-left py-3 px-4 font-semibold">Role</th>
                <th className="text-left py-3 px-4 font-semibold">Status</th>
                <th className="text-left py-3 px-4 font-semibold">Bergabung</th>
                <th className="text-right py-3 px-4 font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {members.map((m) => (
                <tr key={m.uid} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-semibold text-slate-900">
                    {m.fullName}
                    {m.uid === profile?.uid && (
                      <span className="ml-2 text-[11px] font-normal text-emerald-700">(Anda)</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <div className="text-slate-900 font-mono-tabular text-xs">{m.username}</div>
                    <div className="text-xs text-slate-500">{m.email}</div>
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold text-[#0F2A4A]">
                    {ROLE_LABELS[m.role]}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`text-xs font-semibold ${
                        m.status === 'ACTIVE' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {m.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                    {formatJakartaDateTime(m.joinedAt)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(m)}
                        className="p-1.5 text-slate-500 hover:text-[#0F2A4A] rounded"
                        title="Edit User & Role"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResetPassword(m.email)}
                        className="p-1.5 text-slate-500 hover:text-amber-700 rounded"
                        title="Kirim Reset Password"
                      >
                        <KeyRound className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={m.uid === profile?.uid}
                        onClick={() => handleToggleMemberStatus(m)}
                        className="p-1.5 text-slate-500 hover:text-red-600 rounded disabled:opacity-30"
                        title={m.status === 'ACTIVE' ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}
                      >
                        <Power className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pending Invites */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Undangan Akun Menunggu Login Pertama ({invites.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Saat karyawan masuk menggunakan email terdaftar, akun otomatis terhubung ke perusahaan ini dengan role yang ditetapkan.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="text-left py-3 px-4 font-semibold">Nama Lengkap</th>
                <th className="text-left py-3 px-4 font-semibold">Username</th>
                <th className="text-left py-3 px-4 font-semibold">Email</th>
                <th className="text-left py-3 px-4 font-semibold">Role Ditetapkan</th>
                <th className="text-right py-3 px-4 font-semibold">Hapus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invites.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                    Belum ada undangan karyawan yang menunggu.
                  </td>
                </tr>
              ) : (
                invites.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-3 px-4 font-medium text-slate-900">{inv.fullName}</td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600">{inv.username}</td>
                    <td className="py-3 px-4 text-slate-700">{inv.email}</td>
                    <td className="py-3 px-4 text-xs font-semibold text-[#0F2A4A]">
                      {ROLE_LABELS[inv.role]}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteInvite(inv)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                        title="Hapus Undangan"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Audited Support Grants (Platform Super Admin Privacy Boundary) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#0F2A4A]" />
              <h2 className="text-base font-semibold text-slate-900">
                Izin Akses Bantuan Platform Teraudit (Support Grant)
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Secara default, Platform Super Admin <strong>tidak dapat</strong> membaca transaksi perusahaan Anda. Berikan akses sementara berbatas waktu hanya bila dibutuhkan dukungan teknis.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGrantOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F2A4A] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg"
          >
            <Clock className="w-3.5 h-3.5" />
            Beri Izin Bantuan Sementara
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="text-left py-2.5 px-4 font-semibold">Platform Admin</th>
                <th className="text-left py-2.5 px-4 font-semibold">Alasan</th>
                <th className="text-left py-2.5 px-4 font-semibold">Berlaku Hingga</th>
                <th className="text-left py-2.5 px-4 font-semibold">Status</th>
                <th className="text-right py-2.5 px-4 font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {supportGrants.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    Tidak ada izin akses bantuan aktif. Seluruh data operasional 100% tertutup dari pihak eksternal.
                  </td>
                </tr>
              ) : (
                supportGrants.map((g) => {
                  const expired = g.expiresAt ? g.expiresAt.toMillis() <= Date.now() : true;
                  const activeNow = g.isActive && !expired;
                  return (
                    <tr key={g.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{g.adminEmail || g.adminUid}</div>
                        <div className="font-mono-tabular text-[11px] text-slate-500">{g.adminUid}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{g.reason}</td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-600">
                        {formatJakartaDateTime(g.expiresAt)}
                      </td>
                      <td className="py-3 px-4 font-semibold">
                        <span className={activeNow ? 'text-emerald-700' : 'text-slate-400'}>
                          {activeNow ? 'AKTIF' : expired ? 'KADALUARSA' : 'DICABUT'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {activeNow && (
                          <button
                            type="button"
                            onClick={() => handleRevokeGrant(g)}
                            className="text-xs font-semibold text-red-600 hover:underline"
                          >
                            Cabut Sekarang
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* RBAC Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Shield className="w-4 h-4 text-[#0F2A4A]" />
          Matriks Hak Akses Role Perusahaan (Penegakan Multi-Tenant di Database)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 text-xs">
          <RoleCard
            title="SUPER ADMIN PERUSAHAAN"
            items={[
              'Akses penuh seluruh modul perusahaan sendiri',
              'Manajemen user, role, & undangan karyawan',
              'Pengaturan timbangan RS-232, profil & logo',
              'Backup & restore database, izin support teraudit',
            ]}
          />
          <RoleCard
            title="ADMIN"
            items={[
              'Kelola master kendaraan, sopir & muatan',
              'Kelola master supplier & customer',
              'Lihat seluruh transaksi & laporan perusahaan',
              'Persetujuan koreksi & pembatalan tiket',
            ]}
          />
          <RoleCard
            title="OPERATOR"
            items={[
              'Melakukan Timbang Pertama & Kedua',
              'Melihat daftar Pending & Riwayat Tiket',
              'Mencetak tiket timbangan resmi perusahaan',
              'Tidak dapat mengubah transaksi selesai',
            ]}
          />
          <RoleCard
            title="SUPERVISOR"
            items={[
              'Memantau seluruh transaksi & operator',
              'Menyetujui pembatalan & koreksi tiket',
              'Akses penuh laporan Excel/PDF perusahaan',
              'Akses Audit Log khusus perusahaan sendiri',
            ]}
          />
        </div>
      </section>

      {/* Add User Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleCreateInvite}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Tambah User Perusahaan</h2>
              <button type="button" onClick={() => setAddOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
                <input
                  type="text"
                  required
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Username *</label>
                <input
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="operator_pos1"
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email Akun *</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="nama@perusahaan.co.id"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor HP (Opsional)</label>
                <input
                  type="text"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="0812-xxxx-xxxx"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Role Pengguna *</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Undangan hanya berlaku untuk perusahaan <strong>{companySettings.officialName}</strong> ({activeTenant?.companyCode}). Pengguna tidak akan mendapatkan akses ke perusahaan lain.
              </p>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg"
              >
                {saving ? 'Menyimpan...' : 'Kirim Undangan User'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Existing Member Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleSaveMemberEdit}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Edit Anggota &amp; Hak Akses</h2>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="text-xs text-slate-500">{editingMember.email}</div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status Keanggotaan</label>
                <select
                  value={editStatus}
                  disabled={editingMember.uid === profile?.uid}
                  onChange={(e) => setEditStatus(e.target.value as AccountStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:opacity-50"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg"
              >
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Support Grant Modal */}
      {grantOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleCreateSupportGrant}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Beri Izin Bantuan Platform</h2>
              <button type="button" onClick={() => setGrantOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">UID Platform Super Admin *</label>
                <input
                  type="text"
                  required
                  value={grantAdminUid}
                  onChange={(e) => setGrantAdminUid(e.target.value)}
                  placeholder="UID akun platform support"
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email Platform Super Admin</label>
                <input
                  type="email"
                  value={grantAdminEmail}
                  onChange={(e) => setGrantAdminEmail(e.target.value)}
                  placeholder="support@weightech.co.id"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Durasi Akses Sementara</label>
                <select
                  value={grantHours}
                  onChange={(e) => setGrantHours(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value={2}>2 Jam</option>
                  <option value={8}>8 Jam</option>
                  <option value={24}>24 Jam</option>
                  <option value={72}>3 Hari (72 Jam)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Alasan Bantuan (Tercatat di Audit Log) *</label>
                <textarea
                  rows={2}
                  required
                  value={grantReason}
                  onChange={(e) => setGrantReason(e.target.value)}
                  placeholder="Contoh: Bantuan troubleshooting konfigurasi indikator RS-232"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setGrantOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg"
              >
                {saving ? 'Menyimpan...' : 'Aktifkan Izin Sementara'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function RoleCard({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
      <div className="font-bold text-[#0F2A4A]">{title}</div>
      <ul className="space-y-1 text-slate-600 list-disc list-inside">
        {items.map((it) => (
          <li key={it}>{it}</li>
        ))}
      </ul>
    </div>
  );
}
