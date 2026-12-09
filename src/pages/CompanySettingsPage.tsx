import React, { useEffect, useRef, useState } from 'react';
import { Eye, RotateCcw, Save, Upload } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { compressImageToDataUrl } from '../lib/formatters';
import { CompanySettings, DEFAULT_COMPANY_LOGO } from '../types/weighbridge';

export function CompanySettingsPage() {
  const { companySettings, saveCompanySettings } = useData();
  const [form, setForm] = useState<CompanySettings>(companySettings);
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm(companySettings);
  }, [companySettings]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, 256);
      setForm((prev) => ({ ...prev, logoUrl: dataUrl }));
      setNotice({ ok: true, text: 'Logo baru siap digunakan. Klik "Simpan Perubahan" untuk menerapkan.' });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal memproses logo.' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await saveCompanySettings(form);
      setNotice({
        ok: true,
        text: 'Identitas perusahaan berhasil disimpan. Semua tiket baru, dashboard, PDF, dan laporan otomatis menggunakan data terbaru; tiket lama tetap mempertahankan snapshot aslinya.',
      });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Pengaturan Perusahaan</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Identitas resmi perusahaan untuk header aplikasi, tiket timbangan, PDF, Excel, dan laporan
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowPreview((p) => !p)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0F2A4A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
        >
          <Eye className="w-4 h-4" />
          {showPreview ? 'Sembunyikan Preview' : 'Tampilkan Preview'}
        </button>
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

      {/* Live Official Letterhead Preview */}
      {showPreview && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
            Preview Kop Resmi Tiket &amp; Laporan
          </div>
          <div className="bg-[#0F2A4A] text-white px-7 py-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 bg-white rounded-lg p-1.5 flex items-center justify-center shrink-0">
                <img
                  src={form.logoUrl || DEFAULT_COMPANY_LOGO}
                  alt={form.officialName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <div className="text-lg font-bold tracking-tight">{form.officialName}</div>
                <div className="text-xs text-slate-200 mt-0.5">
                  {[form.address, form.city, form.province, form.postalCode].filter(Boolean).join(', ')}
                </div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Telp: {form.phone}
                  {form.whatsapp ? ` · WA: ${form.whatsapp}` : ''}
                  {form.email ? ` · Email: ${form.email}` : ''}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-semibold text-emerald-300">{form.siteName}</div>
              <div className="text-[11px] text-slate-300">{form.siteAddress}</div>
              <div className="text-[11px] text-slate-300 mt-1">
                PJ: {form.picName} ({form.picTitle})
              </div>
            </div>
          </div>
          <div className="h-1 bg-emerald-600" />
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        {/* Logo Upload Row */}
        <div className="flex flex-wrap items-center gap-5 pb-6 border-b border-slate-200">
          <div className="w-20 h-20 rounded-xl border border-slate-200 bg-slate-50 p-2 flex items-center justify-center shrink-0">
            <img
              src={form.logoUrl || DEFAULT_COMPANY_LOGO}
              alt="Logo Perusahaan"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="space-y-2">
            <div className="text-sm font-semibold text-slate-900">Logo Resmi Perusahaan</div>
            <p className="text-xs text-slate-500">
              Format PNG/JPG/WebP. Otomatis dioptimalkan agar tampil tajam di tiket cetak, PDF, dan header.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Logo
              </button>
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, logoUrl: DEFAULT_COMPANY_LOGO }))}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Logo Default WeighTech
              </button>
            </div>
          </div>
        </div>

        {/* All 17 Fields */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <InputField
              label="Nama Resmi Perusahaan *"
              required
              value={form.officialName}
              onChange={(v) => setForm((p) => ({ ...p, officialName: v }))}
            />
          </div>
          <InputField
            label="Nama Singkat Perusahaan *"
            required
            value={form.shortName}
            onChange={(v) => setForm((p) => ({ ...p, shortName: v }))}
          />
          <div className="md:col-span-3">
            <InputField
              label="Alamat Lengkap *"
              required
              value={form.address}
              onChange={(v) => setForm((p) => ({ ...p, address: v }))}
            />
          </div>
          <InputField
            label="Kota / Kabupaten"
            value={form.city}
            onChange={(v) => setForm((p) => ({ ...p, city: v }))}
          />
          <InputField
            label="Provinsi"
            value={form.province}
            onChange={(v) => setForm((p) => ({ ...p, province: v }))}
          />
          <InputField
            label="Kode Pos"
            value={form.postalCode}
            onChange={(v) => setForm((p) => ({ ...p, postalCode: v }))}
          />
          <InputField
            label="Nomor Telepon *"
            required
            value={form.phone}
            onChange={(v) => setForm((p) => ({ ...p, phone: v }))}
          />
          <InputField
            label="WhatsApp"
            value={form.whatsapp}
            onChange={(v) => setForm((p) => ({ ...p, whatsapp: v }))}
          />
          <InputField
            label="Email Resmi"
            type="email"
            value={form.email}
            onChange={(v) => setForm((p) => ({ ...p, email: v }))}
          />
          <InputField
            label="Website"
            value={form.website}
            onChange={(v) => setForm((p) => ({ ...p, website: v }))}
          />
          <InputField
            label="NPWP"
            value={form.npwp}
            onChange={(v) => setForm((p) => ({ ...p, npwp: v }))}
          />
          <InputField
            label="Bidang Usaha"
            value={form.businessField}
            onChange={(v) => setForm((p) => ({ ...p, businessField: v }))}
          />
          <InputField
            label="Nama Lokasi / Site Timbangan *"
            required
            value={form.siteName}
            onChange={(v) => setForm((p) => ({ ...p, siteName: v }))}
          />
          <div className="md:col-span-2">
            <InputField
              label="Alamat Lokasi Timbangan"
              value={form.siteAddress}
              onChange={(v) => setForm((p) => ({ ...p, siteAddress: v }))}
            />
          </div>
          <InputField
            label="Nama Penanggung Jawab *"
            required
            value={form.picName}
            onChange={(v) => setForm((p) => ({ ...p, picName: v }))}
          />
          <div className="md:col-span-2">
            <InputField
              label="Jabatan Penanggung Jawab"
              value={form.picTitle}
              onChange={(v) => setForm((p) => ({ ...p, picTitle: v }))}
            />
          </div>
        </div>

        <div className="flex items-center justify-end pt-4 border-t border-slate-200">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan Perusahaan'}
          </button>
        </div>
      </form>
    </div>
  );
}

function InputField({
  label,
  value,
  onChange,
  required = false,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  type?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-700 mb-1.5">{label}</label>
      <input
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
      />
    </div>
  );
}
