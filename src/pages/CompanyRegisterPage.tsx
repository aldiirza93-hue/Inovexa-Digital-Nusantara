import React, { useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  APP_NAME,
  APP_TAGLINE,
  DEFAULT_COMPANY_LOGO,
  PLAN_LABELS,
  TenantPlan,
} from '../types/weighbridge';

interface CompanyRegisterPageProps {
  onBack: () => void;
  onGoLogin?: () => void;
  onRegistered?: (tenantId: string) => void;
}

export function CompanyRegisterPage({ onBack, onGoLogin, onRegistered }: CompanyRegisterPageProps) {
  const {
    firebaseUser,
    globalProfile,
    registerCompanyWithEmail,
    registerCompanyWithGoogle,
    registerCompanyForCurrentUser,
  } = useAuth();

  // Company Data
  const [officialName, setOfficialName] = useState('');
  const [shortName, setShortName] = useState('');
  const [logoUrl, setLogoUrl] = useState(DEFAULT_COMPANY_LOGO);
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [province, setProvince] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [phone, setPhone] = useState('');
  const [companyEmail, setCompanyEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [npwp, setNpwp] = useState('');
  const [businessField, setBusinessField] = useState('');
  const [plan, setPlan] = useState<TenantPlan>('PROFESSIONAL');

  // Owner / Admin Data
  const [ownerFullName, setOwnerFullName] = useState(globalProfile?.fullName || firebaseUser?.displayName || '');
  const [ownerUsername, setOwnerUsername] = useState(globalProfile?.username || '');
  const [ownerEmail, setOwnerEmail] = useState(globalProfile?.email || firebaseUser?.email || '');
  const [ownerPhone, setOwnerPhone] = useState(globalProfile?.phone || '');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{ code: string; name: string } | null>(null);

  const todayFormatted = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('File logo harus berupa gambar (PNG, JPG, WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setLogoUrl(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const validateCompanyFields = (): string | null => {
    if (officialName.trim().length < 3) return 'Nama resmi perusahaan wajib diisi minimal 3 karakter.';
    if (shortName.trim().length < 2) return 'Nama singkat perusahaan wajib diisi minimal 2 karakter.';
    if (address.trim().length < 5) return 'Alamat lengkap perusahaan wajib diisi.';
    if (city.trim().length < 2) return 'Kota / kabupaten wajib diisi.';
    if (province.trim().length < 2) return 'Provinsi wajib diisi.';
    if (phone.trim().length < 6) return 'Nomor telepon perusahaan wajib diisi.';
    if (!companyEmail.trim().includes('@')) return 'Email perusahaan wajib valid dan unik.';
    if (businessField.trim().length < 2) return 'Bidang usaha perusahaan wajib diisi.';
    if (ownerFullName.trim().length < 2) return 'Nama lengkap pemilik / admin wajib diisi.';
    if (ownerUsername.trim().length < 2) return 'Username admin wajib diisi minimal 2 karakter.';
    return null;
  };

  const buildPayload = () => ({
    officialName,
    shortName,
    logoUrl,
    address,
    city,
    province,
    postalCode,
    phone,
    email: companyEmail,
    website,
    npwp,
    businessField,
    ownerFullName,
    ownerUsername,
    ownerPhone,
    plan,
  });

  const handleSubmitEmailRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const err = validateCompanyFields();
    if (err) {
      setErrorMsg(err);
      return;
    }

    setSubmitting(true);
    try {
      if (firebaseUser) {
        const res = await registerCompanyForCurrentUser(buildPayload());
        setSuccessInfo({ code: res.companyCode, name: officialName.trim() });
        onRegistered?.(res.tenantId);
      } else {
        if (!ownerEmail.trim().includes('@')) {
          setErrorMsg('Email admin pemilik wajib valid.');
          setSubmitting(false);
          return;
        }
        if (ownerPassword.length < 6) {
          setErrorMsg('Password admin minimal 6 karakter.');
          setSubmitting(false);
          return;
        }
        if (ownerPassword !== confirmPassword) {
          setErrorMsg('Konfirmasi password tidak cocok.');
          setSubmitting(false);
          return;
        }
        const res = await registerCompanyWithEmail(ownerEmail, ownerPassword, buildPayload());
        setSuccessInfo({ code: res.companyCode, name: officialName.trim() });
        onRegistered?.(res.tenantId);
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Gagal mendaftarkan perusahaan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleRegistration = async () => {
    setErrorMsg(null);
    const err = validateCompanyFields();
    if (err) {
      setErrorMsg(err);
      return;
    }
    setSubmitting(true);
    try {
      const res = await registerCompanyWithGoogle(buildPayload());
      setSuccessInfo({ code: res.companyCode, name: officialName.trim() });
      onRegistered?.(res.tenantId);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Gagal mendaftarkan perusahaan dengan akun Google.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navigation Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali
          </button>

          <div className="flex items-center gap-2.5">
            <img
              src={DEFAULT_COMPANY_LOGO}
              alt={APP_NAME}
              className="w-8 h-8 rounded-lg object-contain border border-slate-200 p-0.5 bg-white"
            />
            <div className="hidden sm:block">
              <div className="text-sm font-bold text-[#0F2A4A] leading-none">{APP_NAME}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{APP_TAGLINE}</div>
            </div>
          </div>

          {!firebaseUser && onGoLogin ? (
            <button
              type="button"
              onClick={onGoLogin}
              className="text-sm font-semibold text-[#0F2A4A] hover:underline"
            >
              Sudah terdaftar? Login
            </button>
          ) : (
            <div className="text-xs text-slate-500 truncate max-w-[180px]">
              {firebaseUser?.email || ''}
            </div>
          )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        {/* Page Heading */}
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Registrasi Perusahaan Multi-Tenant
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Daftarkan Perusahaan Baru ke {APP_NAME}
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Setiap perusahaan memperoleh ruang data terisolasi tersendiri (transaksi, nomor tiket, master data,
            pengaturan timbangan RS-232, logo tiket, dan manajemen operator mandiri).
          </p>
        </div>

        {successInfo && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-sm">
              <div className="font-bold">Registrasi Berhasil — Kode Perusahaan: {successInfo.code}</div>
              <p className="text-emerald-800 mt-0.5">
                Ruang data terisolasi untuk <strong>{successInfo.name}</strong> telah aktif dan akun Super Admin perusahaan telah terhubung. Mengarahkan ke dashboard perusahaan...
              </p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm leading-relaxed">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmitEmailRegistration} className="space-y-6">
          {/* SECTION 1: DATA PERUSAHAAN */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center gap-2.5">
              <Building2 className="w-4 h-4 text-[#0F2A4A]" />
              <h2 className="text-sm font-bold text-slate-900">1. Data Identitas Perusahaan</h2>
            </div>

            <div className="p-6 space-y-5">
              {/* Logo Upload */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-slate-100">
                <div className="w-20 h-20 rounded-xl border border-slate-200 bg-slate-50 p-2 flex items-center justify-center shrink-0 overflow-hidden">
                  <img src={logoUrl} alt="Preview Logo Perusahaan" className="w-full h-full object-contain" />
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-800">Logo Perusahaan (Tampil di Dashboard, Tiket &amp; Laporan PDF)</div>
                  <p className="text-xs text-slate-500">
                    Format PNG / JPG / WebP. Otomatis disesuaikan resolusinya agar cetak tiket tajam dan cepat.
                  </p>
                  <label className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-[#0F2A4A] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer transition-colors">
                    <ImagePlus className="w-3.5 h-3.5" />
                    Unggah Logo Perusahaan
                    <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nama Resmi Perusahaan <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={officialName}
                    onChange={(e) => setOfficialName(e.target.value)}
                    placeholder="Contoh: PT. Nusantara Logistik Sejahtera"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nama Singkat Perusahaan <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value)}
                    placeholder="Contoh: NLS"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Alamat Lengkap <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Jl. Raya Industri No. 12, Kawasan Pergudangan..."
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kota / Kabupaten <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Balikpapan / Surabaya / Jakarta"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Provinsi <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                    placeholder="Kalimantan Timur / Jawa Timur"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kode Pos
                  </label>
                  <input
                    type="text"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="76114"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nomor Telepon Perusahaan <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(0542) 884-2100"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Email Perusahaan (Unik) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={companyEmail}
                    onChange={(e) => setCompanyEmail(e.target.value)}
                    placeholder="operasional@perusahaan.co.id"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Divalidasi unik untuk mencegah pendaftaran perusahaan duplikat.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Website
                  </label>
                  <input
                    type="text"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://www.perusahaan.co.id"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    NPWP <span className="text-slate-400 font-normal">(Opsional)</span>
                  </label>
                  <input
                    type="text"
                    value={npwp}
                    onChange={(e) => setNpwp(e.target.value)}
                    placeholder="01.234.567.8-901.000"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Bidang Usaha <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={businessField}
                    onChange={(e) => setBusinessField(e.target.value)}
                    placeholder="Perkebunan Sawit / Pertambangan / Logistik / Manufaktur"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 2: DATA ADMIN PEMILIK */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <UserCheck className="w-4 h-4 text-[#0F2A4A]" />
                <h2 className="text-sm font-bold text-slate-900">2. Data Super Admin / Pemilik Perusahaan</h2>
              </div>
              {firebaseUser && (
                <span className="text-xs font-medium text-emerald-700">
                  Terhubung sebagai {firebaseUser.email}
                </span>
              )}
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Lengkap Pemilik / Admin <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={ownerFullName}
                  onChange={(e) => setOwnerFullName(e.target.value)}
                  placeholder="Nama lengkap penanggung jawab"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Username <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={ownerUsername}
                  onChange={(e) => setOwnerUsername(e.target.value)}
                  placeholder="admin_perusahaan"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email Admin <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  required={!firebaseUser}
                  disabled={Boolean(firebaseUser)}
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="admin@perusahaan.co.id"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A] disabled:bg-slate-100 disabled:text-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nomor Telepon / WhatsApp Admin <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="0812-3456-7890"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                />
              </div>

              {!firebaseUser && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Password <span className="text-slate-400 font-normal">(untuk daftar via Email/Password)</span>
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={ownerPassword}
                        onChange={(e) => setOwnerPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full pl-10 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Konfirmasi Password
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ulangi password"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                    />
                  </div>
                </>
              )}
            </div>
          </section>

          {/* SECTION 3: DATA AKUN OTOMATIS & PAKET */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#0F2A4A]" />
              <h2 className="text-sm font-bold text-slate-900">3. Data Akun Perusahaan &amp; Paket Layanan</h2>
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Kode Perusahaan</div>
                <div className="font-mono-tabular font-bold text-[#0F2A4A] mt-1">Otomatis (COMP-XXXX)</div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Tanggal Pendaftaran</div>
                <div className="font-semibold text-slate-800 mt-1">{todayFormatted}</div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Status Perusahaan</div>
                <div className="font-semibold text-emerald-700 mt-1">AKTIF (Langsung Operasional)</div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                  Paket Layanan
                </label>
                <select
                  value={plan}
                  onChange={(e) => setPlan(e.target.value as TenantPlan)}
                  className="w-full text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-md px-2.5 py-1 focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                >
                  {(['STARTER', 'PROFESSIONAL', 'ENTERPRISE'] as TenantPlan[]).map((p) => (
                    <option key={p} value={p}>
                      {PLAN_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* SUBMIT ACTIONS */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
            <div className="text-xs text-slate-600 max-w-md leading-relaxed">
              Dengan mendaftar, sistem akan membuat ruang database terisolasi khusus perusahaan Anda, menetapkan akun ini sebagai <strong>Super Admin Perusahaan</strong>, dan mengarahkan langsung ke dashboard operasional.
            </div>

            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              {firebaseUser ? (
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-3 text-sm font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Membuat Ruang Data Perusahaan...' : 'Daftarkan Perusahaan Sekarang'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleGoogleRegistration}
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors disabled:opacity-50"
                  >
                    <svg className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
                    </svg>
                    {submitting ? 'Memproses...' : 'Daftar dengan Akun Google'}
                  </button>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-3 text-sm font-semibold text-[#0F2A4A] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors disabled:opacity-50"
                  >
                    {submitting ? 'Memproses...' : 'Daftar dengan Email & Password'}
                  </button>
                </>
              )}
            </div>
          </div>
        </form>
      </main>
    </div>
  );
}
