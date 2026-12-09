import React from 'react';
import { ArrowRight, Building2, LogOut, Plus, Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { APP_NAME, APP_TAGLINE, DEFAULT_COMPANY_LOGO, ROLE_LABELS } from '../types/weighbridge';

interface CompanySelectPageProps {
  onOpenRegisterCompany: () => void;
  onOpenPlatformAdmin?: () => void;
}

export function CompanySelectPage({
  onOpenRegisterCompany,
  onOpenPlatformAdmin,
}: CompanySelectPageProps) {
  const { globalProfile, memberships, isPlatformAdmin, selectTenant, logout } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={DEFAULT_COMPANY_LOGO}
              alt={APP_NAME}
              className="w-9 h-9 rounded-lg object-contain border border-slate-200 p-0.5 bg-white"
            />
            <div>
              <div className="text-sm font-bold text-[#0F2A4A] leading-none">{APP_NAME}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{APP_TAGLINE}</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:block text-right">
              <div className="text-xs font-semibold text-slate-800">{globalProfile?.fullName}</div>
              <div className="text-[11px] text-slate-500">{globalProfile?.email}</div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Akses Multi-Perusahaan
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-1">
              Pilih Perusahaan Aktif
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Data transaksi, nomor tiket, master data, dan laporan terisolasi penuh untuk masing-masing perusahaan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isPlatformAdmin && onOpenPlatformAdmin && (
              <button
                type="button"
                onClick={onOpenPlatformAdmin}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                <Shield className="w-4 h-4 text-emerald-400" />
                Konsol Platform Super Admin
              </button>
            )}
            <button
              type="button"
              onClick={onOpenRegisterCompany}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              Daftar Perusahaan Baru
            </button>
          </div>
        </div>

        {memberships.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
            <div className="w-14 h-14 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <Building2 className="w-7 h-7" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="text-base font-bold text-slate-900">
                Akun Anda Belum Terhubung ke Perusahaan Mana Pun
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Jika Anda adalah pemilik perusahaan baru, silakan daftarkan perusahaan Anda sekarang.
                Jika Anda adalah operator/karyawan, minta <strong>Super Admin Perusahaan</strong> Anda untuk mengirim undangan ke email <strong>{globalProfile?.email}</strong> lalu muat ulang halaman.
              </p>
            </div>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={onOpenRegisterCompany}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                Daftar Perusahaan Baru
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {memberships.map((m) => {
              const disabled = m.status !== 'ACTIVE';
              return (
                <button
                  key={m.tenantId}
                  type="button"
                  disabled={disabled}
                  onClick={() => selectTenant(m.tenantId)}
                  className="group text-left bg-white border border-slate-200 hover:border-[#0F2A4A] rounded-xl p-5 transition-all disabled:opacity-55 disabled:cursor-not-allowed flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-14 h-14 rounded-xl border border-slate-200 bg-slate-50 p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                      <img
                        src={m.logoUrl || DEFAULT_COMPANY_LOGO}
                        alt={m.companyName}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-mono-tabular font-semibold text-emerald-700">
                        {m.companyCode}
                      </div>
                      <div className="text-base font-bold text-slate-900 truncate mt-0.5">
                        {m.companyName}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 flex items-center gap-2">
                        <span>{ROLE_LABELS[m.role]}</span>
                        <span>&bull;</span>
                        <span className={m.status === 'ACTIVE' ? 'text-emerald-700 font-medium' : 'text-red-600 font-medium'}>
                          {m.status === 'ACTIVE' ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-[#0F2A4A] group-hover:translate-x-0.5 transition-all shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
