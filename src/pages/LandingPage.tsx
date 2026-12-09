import React from 'react';
import {
  ArrowRight,
  Building2,
  Database,
  FileSpreadsheet,
  Lock,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import {
  APP_FULL_TITLE,
  APP_NAME,
  APP_TAGLINE,
  DEFAULT_COMPANY_LOGO,
  LOGIN_HERO_IMAGE,
} from '../types/weighbridge';

interface LandingPageProps {
  onGoLogin: () => void;
  onGoRegister: () => void;
}

export function LandingPage({ onGoLogin, onGoRegister }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          {/* Left: Brand */}
          <div className="flex items-center gap-3 shrink-0">
            <img
              src={DEFAULT_COMPANY_LOGO}
              alt={`Logo ${APP_NAME}`}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-contain border border-slate-200 p-0.5 bg-white"
            />
            <div>
              <div className="text-sm font-bold text-[#0F2A4A] leading-none">{APP_NAME}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{APP_TAGLINE}</div>
            </div>
          </div>

          {/* Center: Quiet Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-xs font-semibold text-slate-600">
            <a href="#kapabilitas" className="hover:text-[#0F2A4A] transition-colors">
              Kapabilitas Operasional
            </a>
            <a href="#isolasi" className="hover:text-[#0F2A4A] transition-colors">
              Isolasi Multi-Perusahaan
            </a>
            <a href="#alur" className="hover:text-[#0F2A4A] transition-colors">
              Alur Kerja
            </a>
          </nav>

          {/* Right: Direct Actions */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onGoLogin}
              className="px-4 py-2 text-xs font-semibold text-[#0F2A4A] hover:bg-slate-100 rounded-lg transition-colors"
            >
              LOGIN
            </button>
            <button
              type="button"
              onClick={onGoRegister}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors"
            >
              DAFTAR PERUSAHAAN BARU
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative bg-[#0B1F3A] text-white overflow-hidden">
        <img
          src={LOGIN_HERO_IMAGE}
          alt={`Operasional Jembatan Timbang ${APP_FULL_TITLE}`}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#08172C] via-[#0B1F3A]/85 to-[#0B1F3A]/55" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28">
          <div className="max-w-3xl space-y-6">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">
              {APP_FULL_TITLE}
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08] text-white [text-wrap:balance]">
              WEIGHBRIDGE MANAGEMENT SYSTEM
            </h1>
            <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-2xl">
              Platform manajemen jembatan timbang truk dua tahap berbasis cloud untuk multi-perusahaan.
              Terintegrasi dengan indikator digital RS-232, penomoran tiket atomik, cetak tiket resmi
              dengan kop perusahaan masing-masing, laporan Excel/PDF, dan isolasi database per perusahaan.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={onGoRegister}
                className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-[#0B1F3A] bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors"
              >
                <Building2 className="w-4 h-4" />
                DAFTAR PERUSAHAAN BARU
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onGoLogin}
                className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/25 rounded-lg transition-colors"
              >
                LOGIN KE SISTEM
              </button>
            </div>

            <div className="pt-8 mt-4 border-t border-white/15 grid grid-cols-2 sm:grid-cols-4 gap-6 text-xs">
              <div>
                <div className="font-mono-tabular text-lg font-bold text-white">RS-232</div>
                <div className="text-slate-300 mt-0.5">Web Serial &amp; Local Bridge</div>
              </div>
              <div>
                <div className="font-mono-tabular text-lg font-bold text-white">2-Stage</div>
                <div className="text-slate-300 mt-0.5">Kosong → Isi / Isi → Kosong</div>
              </div>
              <div>
                <div className="font-mono-tabular text-lg font-bold text-white">100%</div>
                <div className="text-slate-300 mt-0.5">Isolasi Data Per Perusahaan</div>
              </div>
              <div>
                <div className="font-mono-tabular text-lg font-bold text-white">RBAC</div>
                <div className="text-slate-300 mt-0.5">Super Admin, Admin, Supervisor, Operator</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Section */}
      <section id="kapabilitas" className="py-16 lg:py-20 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-2xl space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Kapabilitas Operasional
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Dirancang untuk Pos Timbang Industri Berkecepatan Tinggi
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Seluruh operasional harian—dari pencatatan kendaraan masuk hingga ekspor laporan bulanan—berjalan real-time antar komputer dalam satu perusahaan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <CapabilityItem
              num="01"
              icon={Scale}
              title="Penimbangan Dua Tahap & Indikator RS-232"
              description="Membaca langsung berat stabil dari indikator timbangan digital melalui Web Serial API atau Local Serial Bridge. Mendukung urutan Kosong → Isi maupun Isi → Kosong dengan perhitungan netto otomatis."
            />
            <CapabilityItem
              num="02"
              icon={Database}
              title="Ruang Database Terisolasi Per Perusahaan"
              description="Setiap perusahaan memiliki namespace data sendiri untuk transaksi, nomor tiket harian (WB-YYYYMMDD-0001), kendaraan, sopir, supplier, customer, pengaturan timbangan, dan backup."
            />
            <CapabilityItem
              num="03"
              icon={FileSpreadsheet}
              title="Cetak Tiket Resmi & Ekspor Laporan Excel/PDF"
              description="Setiap tiket timbangan dan dokumen laporan PDF mencetak logo, alamat, penanggung jawab, dan kop resmi milik perusahaan yang sedang login secara otomatis."
            />
            <CapabilityItem
              num="04"
              icon={ShieldCheck}
              title="Manajemen User Mandiri & Audit Log Permanen"
              description="Super Admin Perusahaan mengelola akun Operator, Admin, dan Supervisor secara mandiri. Seluruh aktivitas penimbangan, koreksi, pembatalan, dan cetak ulang tercatat permanen."
            />
          </div>
        </div>
      </section>

      {/* Multi-Tenant Isolation Section */}
      <section id="isolasi" className="py-16 lg:py-20 bg-slate-50 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Keamanan Multi-Tenant
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Isolasi Ketat di Tingkat Database — Nol Kebocoran Lintas Perusahaan
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Pengguna Perusahaan A secara matematis tidak dapat membaca, mencari, mengekspor, ataupun memodifikasi data milik Perusahaan B. Validasi keanggotaan dan status aktif perusahaan ditegakkan langsung oleh aturan keamanan database sisi server.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <Lock className="w-5 h-5 text-[#0F2A4A]" />
              <div className="text-sm font-bold text-slate-900">Verifikasi Keanggotaan Sisi Server</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Setiap operasi baca dan tulis memverifikasi identitas autentikasi pengguna terhadap daftar anggota resmi perusahaan aktif di database.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <Building2 className="w-5 h-5 text-[#0F2A4A]" />
              <div className="text-sm font-bold text-slate-900">Nomor Tiket &amp; Konfigurasi Independen</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Urutan nomor tiket harian, baud rate RS-232, ukuran kertas printer (A4/A5/Thermal), dan kop surat dikelola terpisah per perusahaan.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <ShieldCheck className="w-5 h-5 text-[#0F2A4A]" />
              <div className="text-sm font-bold text-slate-900">Privasi Transaksi Terhadap Platform Admin</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Admin Platform hanya mengelola status langganan perusahaan dan tidak memiliki akses otomatis ke transaksi operasional tanpa izin sementara teraudit dari pemilik perusahaan.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <Database className="w-5 h-5 text-[#0F2A4A]" />
              <div className="text-sm font-bold text-slate-900">Backup &amp; Restore Terbatas Per Tenant</div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Arsip backup JSON terikat pada kode perusahaan masing-masing untuk mencegah pemulihan data lintas perusahaan.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Onboarding Steps */}
      <section id="alur" className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                Mulai dalam Hitungan Menit
              </div>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                Tiga Langkah Aktivasi Perusahaan Baru
              </h2>
            </div>
            <button
              type="button"
              onClick={onGoRegister}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors self-start sm:self-auto"
            >
              Daftar Perusahaan Sekarang
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <StepCard
              step="01"
              title="Registrasi Identitas Perusahaan"
              body="Isi profil resmi perusahaan, unggah logo, dan buat akun Super Admin pemilik. Sistem menerbitkan kode perusahaan unik secara otomatis."
            />
            <StepCard
              step="02"
              title="Atur Timbangan & Undang Operator"
              body="Konfigurasikan parameter serial RS-232, ukuran kertas tiket, master data kendaraan/komoditas, dan tambahkan akun operator pos timbang."
            />
            <StepCard
              step="03"
              title="Operasional Timbang Real-Time"
              body="Jalankan Timbang Pertama, Timbang Kedua, cetak tiket resmi perusahaan, dan pantau laporan tonase serta audit log secara langsung."
            />
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="mt-auto border-t border-slate-200 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="font-semibold text-slate-700">{APP_FULL_TITLE}</div>
          <div>Platform Manajemen Jembatan Timbang Multi-Perusahaan</div>
        </div>
      </footer>
    </div>
  );
}

function CapabilityItem({
  num,
  icon: Icon,
  title,
  description,
}: {
  num: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
}) {
  return (
    <div className="flex gap-4 pb-6 border-b border-slate-100">
      <div className="font-mono-tabular text-xs font-bold text-emerald-700 pt-1 shrink-0">{num}</div>
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4 text-[#0F2A4A]" />
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
      </div>
    </div>
  );
}

function StepCard({ step, title, body }: { step: string; title: string; body: string }) {
  return (
    <div className="p-6 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
      <div className="font-mono-tabular text-xs font-bold text-emerald-700">LANGKAH {step}</div>
      <h3 className="text-base font-bold text-slate-900">{title}</h3>
      <p className="text-xs text-slate-600 leading-relaxed">{body}</p>
    </div>
  );
}
