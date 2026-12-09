import React, { useState } from 'react';
import { ArrowLeft, Building2, Eye, EyeOff, Lock, Mail, Scale, ShieldCheck, Wifi } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { APP_FULL_TITLE, APP_NAME, APP_TAGLINE, DEFAULT_COMPANY_LOGO, LOGIN_HERO_IMAGE } from '../types/weighbridge';

interface LoginPageProps {
  onBackToLanding?: () => void;
  onGoRegisterCompany?: () => void;
}

export function LoginPage({ onBackToLanding, onGoRegisterCompany }: LoginPageProps) {
  const { signInWithGoogle, signInWithEmail, authError, clearAuthError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleGoogleLogin = async () => {
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch {
      // Handled by AuthContext
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Brand & Facility Visual Panel */}
      <div className="relative hidden lg:flex lg:col-span-7 bg-[#0B1F3A] text-white flex-col justify-between overflow-hidden">
        <img
          src={LOGIN_HERO_IMAGE}
          alt={`Stasiun Jembatan Timbang ${APP_FULL_TITLE}`}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08172C] via-[#0B1F3A]/65 to-[#08172C]/40" />

        <div className="relative z-10 p-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-white rounded-xl p-1.5 shadow-sm flex items-center justify-center shrink-0">
              <img
                src={DEFAULT_COMPANY_LOGO}
                alt={`Logo ${APP_NAME}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight text-white">{APP_NAME}</div>
              <div className="text-xs text-emerald-300 font-medium">{APP_TAGLINE}</div>
            </div>
          </div>

          {onBackToLanding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Beranda
            </button>
          )}
        </div>

        <div className="relative z-10 p-10 max-w-2xl space-y-6">
          <h1 className="text-3xl xl:text-4xl font-bold tracking-tight leading-tight text-white [text-wrap:balance]">
            Platform Jembatan Timbang Multi-Perusahaan Terisolasi &amp; Akurat
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed max-w-xl">
            Satu portal login terpusat untuk seluruh perusahaan terdaftar. Setelah autentikasi, sistem
            mengenali perusahaan Anda secara otomatis dan menjaga seluruh transaksi, nomor tiket, serta
            laporan tetap terisolasi per perusahaan.
          </p>

          <div className="grid grid-cols-3 gap-5 pt-4 border-t border-white/15 text-xs">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-emerald-300 font-semibold">
                <Scale className="w-4 h-4" />
                Timbang Dua Tahap
              </div>
              <p className="text-slate-300 leading-relaxed">
                Otomatis hitung berat bersih dari urutan kosong maupun isi dengan RS-232.
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-emerald-300 font-semibold">
                <Wifi className="w-4 h-4" />
                Sinkronisasi Multi-PC
              </div>
              <p className="text-slate-300 leading-relaxed">
                Data pending tampil langsung di seluruh pos timbangan internal perusahaan.
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-emerald-300 font-semibold">
                <ShieldCheck className="w-4 h-4" />
                Isolasi Multi-Tenant
              </div>
              <p className="text-slate-300 leading-relaxed">
                Database, tiket, master data, dan user setiap perusahaan terpisah total.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-14 bg-white">
        <div className="w-full max-w-md mx-auto space-y-6">
          {onBackToLanding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="lg:hidden inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-4 h-4" />
              Kembali ke Beranda
            </button>
          )}

          {/* Header Identity */}
          <div className="space-y-3">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl border border-slate-200 bg-white p-1.5 flex items-center justify-center shrink-0">
                <img
                  src={DEFAULT_COMPANY_LOGO}
                  alt={`Logo ${APP_NAME}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <div className="text-base font-bold text-[#0F2A4A] leading-tight">{APP_NAME}</div>
                <div className="text-xs font-medium text-slate-500">{APP_TAGLINE}</div>
              </div>
            </div>
            <div className="pt-1">
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Login Multi-Company</h2>
              <p className="text-sm text-slate-600 mt-1">
                Masuk dengan akun perusahaan Anda. Jika memiliki akses ke beberapa perusahaan, Anda dapat memilih perusahaan aktif setelah login.
              </p>
            </div>
          </div>

          {authError && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
              {authError}
            </div>
          )}

          {/* Primary Google Sign-In */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={submitting}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors disabled:opacity-50"
            >
              <svg className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                />
              </svg>
              {submitting ? 'Memproses Login...' : 'Masuk dengan Akun Google'}
            </button>
          </div>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink mx-3 text-xs text-slate-400">atau login dengan email / username</span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {/* Email / Username & Password Form */}
          <form onSubmit={handleEmailSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email atau Username
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-email"
                  type="text"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearAuthError();
                  }}
                  placeholder="admin@perusahaan.co.id atau username"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A] focus:border-[#0F2A4A]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    clearAuthError();
                  }}
                  placeholder="Masukkan password Anda"
                  className="w-full pl-10 pr-11 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A] focus:border-[#0F2A4A]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-semibold text-[#0F2A4A] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors disabled:opacity-50"
            >
              Login dengan Email / Username
            </button>
          </form>

          {onGoRegisterCompany && (
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
              <div className="text-xs text-slate-600">Perusahaan Anda belum terdaftar?</div>
              <button
                type="button"
                onClick={onGoRegisterCompany}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F2A4A] hover:underline"
              >
                <Building2 className="w-3.5 h-3.5" />
                Daftar Perusahaan Baru
              </button>
            </div>
          )}

          <div className="text-[11px] text-slate-500 leading-relaxed">
            Seluruh aktivitas penimbangan, cetak tiket, dan perubahan data tercatat di audit log terisolasi milik masing-masing perusahaan.
          </div>
        </div>
      </div>
    </div>
  );
}
