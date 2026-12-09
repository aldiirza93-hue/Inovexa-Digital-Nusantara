import React, { useState } from 'react';
import { KeyRound, Save, UserCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatJakartaDateTime } from '../lib/formatters';
import { ROLE_LABELS } from '../types/weighbridge';

export function ProfilePage() {
  const {
    profile,
    activeTenant,
    memberships,
    isPlatformAdmin,
    updateOwnProfile,
    changeOwnPassword,
    requestPasswordReset,
  } = useAuth();
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  if (!profile) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setNotice(null);
    try {
      await updateOwnProfile(fullName, username);
      setNotice({ ok: true, text: 'Profil akun Anda berhasil diperbarui.' });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal memperbarui profil.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (newPassword.length < 6) {
      setNotice({ ok: false, text: 'Password baru minimal 6 karakter.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setNotice({ ok: false, text: 'Konfirmasi password tidak cocok.' });
      return;
    }
    setSavingPwd(true);
    try {
      await changeOwnPassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setNotice({ ok: true, text: 'Password akun berhasil diubah.' });
    } catch (err) {
      setNotice({
        ok: false,
        text: `Perubahan password memerlukan login ulang terbaru atau akun Email/Password aktif (${err instanceof Error ? err.message : 'info'}).`,
      });
    } finally {
      setSavingPwd(false);
    }
  };

  const handleResetEmail = async () => {
    setNotice(null);
    try {
      await requestPasswordReset(profile.email);
      setNotice({ ok: true, text: `Tautan reset password dikirim ke ${profile.email}.` });
    } catch (err) {
      setNotice({
        ok: false,
        text: `Untuk akun Google, kata sandi dikelola melalui keamanan Akun Google (${err instanceof Error ? err.message : 'info'}).`,
      });
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Profil Saya</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Informasi akun aktif, keanggotaan perusahaan, peran RBAC, dan pengaturan keamanan kata sandi Anda
        </p>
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

      {/* Account Overview */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-xl bg-[#0F2A4A] text-white flex items-center justify-center shrink-0">
            <UserCircle className="w-8 h-8" />
          </div>
          <div>
            <div className="text-lg font-bold text-slate-900">{profile.fullName}</div>
            <div className="text-xs text-slate-500">
              {profile.email} · Username: <span className="font-mono-tabular">{profile.username}</span>
            </div>
            <div className="mt-1 text-xs font-semibold text-[#0F2A4A]">
              Role Aktif: {ROLE_LABELS[profile.role]} · Status: {profile.status}
              {isPlatformAdmin && ' · Platform Super Admin'}
            </div>
            {activeTenant && (
              <div className="mt-0.5 text-xs text-slate-600">
                Perusahaan Aktif: <strong>{activeTenant.officialName}</strong>{' '}
                <span className="font-mono-tabular">({activeTenant.companyCode})</span> · Total akses:{' '}
                {memberships.length} perusahaan
              </div>
            )}
          </div>
        </div>
        <div className="text-xs text-slate-500 text-right">
          <div>Terdaftar: {formatJakartaDateTime(profile.createdAt)}</div>
          <div>Terakhir Login: {formatJakartaDateTime(profile.lastLoginAt)}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Edit Profile */}
        <form
          onSubmit={handleSaveProfile}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900 border-b border-slate-200 pb-3">
            Perbarui Informasi Profil
          </h2>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email (Terkunci)</label>
            <input
              type="text"
              disabled
              value={profile.email}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-500"
            />
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {savingProfile ? 'Menyimpan...' : 'Simpan Profil'}
          </button>
        </form>

        {/* Change Password */}
        <form
          onSubmit={handleChangePassword}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900 border-b border-slate-200 pb-3">
            Ganti Password
          </h2>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Password Baru</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Konfirmasi Password Baru
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi password baru"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={savingPwd}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4" />
              {savingPwd ? 'Memproses...' : 'Ubah Password'}
            </button>
            <button
              type="button"
              onClick={handleResetEmail}
              className="px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Kirim Email Reset
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
