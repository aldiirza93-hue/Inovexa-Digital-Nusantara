import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Printer, RotateCcw, Save, Scale } from 'lucide-react';
import { serverTimestamp, setDoc } from 'firebase/firestore';
import { ConfirmModal } from '../components/ConfirmModal';
import { LiveWeightPanel } from '../components/LiveWeightPanel';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useScale } from '../contexts/ScaleContext';
import { tenantDoc } from '../lib/firebase';
import { formatKg, generateDocId, sanitizePlate } from '../lib/formatters';
import {
  NavPage,
  TransactionCategory,
  VEHICLE_TYPES,
  VehicleType,
  WeighingOrder,
  WeighingTransaction,
} from '../types/weighbridge';

interface FirstWeighPageProps {
  onNavigate: (page: NavPage) => void;
  onPrintTicket: (tx: WeighingTransaction) => void;
}

export function FirstWeighPage({ onNavigate, onPrintTicket }: FirstWeighPageProps) {
  const { profile, activeTenantId, canAccessPage } = useAuth();
  const {
    suppliers,
    customers,
    vehicles,
    drivers,
    products,
    weighingSettings,
    createFirstWeigh,
  } = useData();
  const { reading } = useScale();

  const [category, setCategory] = useState<TransactionCategory>('SUPPLIER');
  const [weighingOrder, setWeighingOrder] = useState<WeighingOrder>('GROSS_FIRST');
  const [partyId, setPartyId] = useState('');
  const [customPartyName, setCustomPartyName] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('Tronton');
  const [saveNewVehicle, setSaveNewVehicle] = useState(false);
  const [driverId, setDriverId] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [productId, setProductId] = useState('');
  const [customProductName, setCustomProductName] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [notes, setNotes] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdTx, setCreatedTx] = useState<WeighingTransaction | null>(null);

  const activeParties = useMemo(
    () => (category === 'SUPPLIER' ? suppliers : customers).filter((p) => p.isActive),
    [category, customers, suppliers]
  );
  const activeVehicles = useMemo(() => vehicles.filter((v) => v.isActive), [vehicles]);
  const activeDrivers = useMemo(() => drivers.filter((d) => d.isActive), [drivers]);
  const activeProducts = useMemo(() => products.filter((p) => p.isActive), [products]);

  const selectedParty = activeParties.find((p) => p.id === partyId);
  const resolvedPartyName = selectedParty ? selectedParty.name : customPartyName.trim();
  const selectedProduct = activeProducts.find((p) => p.id === productId);
  const resolvedProductName = selectedProduct ? selectedProduct.name : customProductName.trim();

  const minWeight = weighingSettings.minValidWeightKg || 100;
  const isWeightReady =
    reading.isValid &&
    reading.isStable &&
    reading.weightKg !== null &&
    reading.weightKg >= minWeight &&
    reading.source !== null;

  const handleSelectVehicle = (selectedId: string) => {
    setVehicleId(selectedId);
    const v = activeVehicles.find((item) => item.id === selectedId);
    if (v) {
      setPlateNumber(v.plateNumber);
      setVehicleType(v.vehicleType);
      setSaveNewVehicle(false);
      // Auto-suggest driver linked to this plate
      const matchedDriver = activeDrivers.find(
        (d) => sanitizePlate(d.defaultPlate) === sanitizePlate(v.plateNumber)
      );
      if (matchedDriver && !driverName) {
        setDriverId(matchedDriver.id);
        setDriverName(matchedDriver.name);
        setDriverPhone(matchedDriver.phone);
      }
    }
  };

  const handleSelectDriver = (selectedId: string) => {
    setDriverId(selectedId);
    const d = activeDrivers.find((item) => item.id === selectedId);
    if (d) {
      setDriverName(d.name);
      setDriverPhone(d.phone);
      if (!plateNumber && d.defaultPlate) {
        setPlateNumber(d.defaultPlate);
        const matchedVehicle = activeVehicles.find(
          (v) => sanitizePlate(v.plateNumber) === sanitizePlate(d.defaultPlate)
        );
        if (matchedVehicle) {
          setVehicleId(matchedVehicle.id);
          setVehicleType(matchedVehicle.vehicleType);
        }
      }
    }
  };

  const resetForm = () => {
    setPartyId('');
    setCustomPartyName('');
    setPlateNumber('');
    setVehicleId('');
    setVehicleType('Tronton');
    setSaveNewVehicle(false);
    setDriverId('');
    setDriverName('');
    setDriverPhone('');
    setProductId('');
    setCustomProductName('');
    setOrigin('');
    setDestination('');
    setNotes('');
    setFormError(null);
  };

  const validateAndRequestConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!resolvedPartyName) {
      setFormError(`Pilih atau masukkan nama ${category === 'SUPPLIER' ? 'Supplier' : 'Customer'}.`);
      return;
    }
    if (sanitizePlate(plateNumber).length < 3) {
      setFormError('Plat nomor kendaraan wajib diisi minimal 3 karakter.');
      return;
    }
    if (driverName.trim().length < 2) {
      setFormError('Nama sopir wajib diisi.');
      return;
    }
    if (!resolvedProductName) {
      setFormError('Jenis muatan wajib dipilih atau diisi.');
      return;
    }
    if (!isWeightReady || reading.weightKg === null || !reading.source) {
      setFormError(
        `Berat belum siap disimpan. Pastikan indikator terhubung (atau Mode Simulasi aktif), berstatus STABLE, dan minimal ${formatKg(minWeight)}.`
      );
      return;
    }

    setConfirmOpen(true);
  };

  const handleConfirmSave = async () => {
    if (!isWeightReady || reading.weightKg === null || !reading.source) {
      setFormError('Pembacaan timbangan tidak stabil saat akan disimpan. Tunggu hingga STABLE.');
      setConfirmOpen(false);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      let resolvedVehId = vehicleId;
      const cleanPlate = sanitizePlate(plateNumber);

      // Optionally register new vehicle into active tenant's master vehicles
      if (saveNewVehicle && !vehicleId && profile && activeTenantId) {
        const existsPlate = vehicles.find((v) => sanitizePlate(v.plateNumber) === cleanPlate);
        if (!existsPlate) {
          const newVehId = generateDocId('veh');
          await setDoc(tenantDoc(activeTenantId, 'vehicles', newVehId), {
            tenantId: activeTenantId,
            plateNumber: cleanPlate,
            vehicleType,
            ownerCompany: resolvedPartyName.slice(0, 160),
            notes: 'Ditambahkan otomatis saat Timbang Pertama',
            isActive: true,
            createdBy: profile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          resolvedVehId = newVehId;
        }
      }

      const saved = await createFirstWeigh({
        category,
        partyId: selectedParty?.id || '',
        partyCode: selectedParty?.code || '',
        partyName: resolvedPartyName,
        vehicleId: resolvedVehId,
        plateNumber: cleanPlate,
        vehicleType,
        driverId,
        driverName: driverName.trim(),
        driverPhone: driverPhone.trim(),
        productId: selectedProduct?.id || '',
        productName: resolvedProductName,
        origin: origin.trim(),
        destination: destination.trim(),
        weighingOrder,
        firstWeightKg: reading.weightKg,
        firstWeightSource: reading.source,
        firstWeightRaw: reading.rawFrame,
        notes: notes.trim(),
      });

      setCreatedTx(saved);
      setConfirmOpen(false);
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan Timbang Pertama.');
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Timbang Pertama (Masuk)</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Catat kendaraan masuk dan hasil penimbangan tahap pertama untuk menghasilkan nomor tiket otomatis
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('pending')}
          className="px-4 py-2 text-xs font-semibold text-[#0F2A4A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
        >
          Lihat Daftar Pending
        </button>
      </div>

      {/* Prominent Live Weight Display */}
      <LiveWeightPanel
        compact
        onOpenSettings={canAccessPage('scale-settings') ? () => onNavigate('scale-settings') : undefined}
      />

      {/* Success Banner after ticket created */}
      {createdTx && (
        <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold text-emerald-950">
                Timbang Pertama Berhasil Disimpan — Tiket{' '}
                <span className="font-mono-tabular">{createdTx.ticketNumber}</span>
              </div>
              <p className="text-xs text-emerald-800 mt-1">
                Plat <strong className="font-mono-tabular">{createdTx.plateNumber}</strong> ·{' '}
                {createdTx.partyName} · {createdTx.productName} · Berat Pertama:{' '}
                <strong className="font-mono-tabular">{formatKg(createdTx.firstWeightKg)}</strong>{' '}
                · Status: <strong>PENDING</strong> (langsung tampil di seluruh komputer).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onPrintTicket(createdTx)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Preview / Cetak Tiket
            </button>
            <button
              type="button"
              onClick={() => setCreatedTx(null)}
              className="px-3 py-2 text-xs font-medium text-emerald-900 hover:underline"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {formError && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-sm text-red-800">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}

      <form onSubmit={validateAndRequestConfirm} className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left Form Fields */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          {/* Step 1: Weighing Sequence & Category */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pb-5 border-b border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                1. Kategori Transaksi
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                {(['SUPPLIER', 'CUSTOMER'] as TransactionCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategory(cat);
                      setPartyId('');
                      setCustomPartyName('');
                      // Smart default: Suppliers normally arrive loaded (GROSS_FIRST), Customers arrive empty (TARE_FIRST)
                      setWeighingOrder(cat === 'SUPPLIER' ? 'GROSS_FIRST' : 'TARE_FIRST');
                    }}
                    className={`py-2.5 px-3 text-xs font-semibold rounded-md transition-colors ${
                      category === cat
                        ? 'bg-[#0F2A4A] text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat === 'SUPPLIER' ? 'SUPPLIER (Masuk)' : 'CUSTOMER (Keluar)'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                2. Urutan Penimbangan Dua Tahap
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setWeighingOrder('TARE_FIRST')}
                  className={`py-2.5 px-3 text-xs font-semibold rounded-md transition-colors ${
                    weighingOrder === 'TARE_FIRST'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Kosong → Isi
                </button>
                <button
                  type="button"
                  onClick={() => setWeighingOrder('GROSS_FIRST')}
                  className={`py-2.5 px-3 text-xs font-semibold rounded-md transition-colors ${
                    weighingOrder === 'GROSS_FIRST'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Isi → Kosong
                </button>
              </div>
            </div>
          </div>

          {/* Step 2: Party, Vehicle, Driver, Product */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Party Selector */}
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nama {category === 'SUPPLIER' ? 'Supplier' : 'Customer'} *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={partyId}
                  onChange={(e) => {
                    setPartyId(e.target.value);
                    if (e.target.value) setCustomPartyName('');
                  }}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                >
                  <option value="">
                    -- Pilih {category === 'SUPPLIER' ? 'Supplier' : 'Customer'} Terdaftar --
                  </option>
                  {activeParties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={selectedParty ? selectedParty.name : customPartyName}
                  disabled={Boolean(selectedParty)}
                  onChange={(e) => setCustomPartyName(e.target.value)}
                  placeholder={`Atau ketik nama ${category === 'SUPPLIER' ? 'supplier' : 'customer'} baru`}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                />
              </div>
            </div>

            {/* Vehicle Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Pilih Kendaraan Terdaftar
              </label>
              <select
                value={vehicleId}
                onChange={(e) => handleSelectVehicle(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
              >
                <option value="">-- Pilih dari Master Kendaraan --</option>
                {activeVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plateNumber} ({v.vehicleType})
                  </option>
                ))}
              </select>
            </div>

            {/* Plate Number Input */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Plat Nomor Kendaraan *
              </label>
              <input
                type="text"
                required
                value={plateNumber}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setPlateNumber(val);
                  const found = activeVehicles.find(
                    (v) => sanitizePlate(v.plateNumber) === sanitizePlate(val)
                  );
                  setVehicleId(found ? found.id : '');
                  if (found) setVehicleType(found.vehicleType);
                }}
                placeholder="Contoh: KT 8421 LA"
                className="w-full px-3.5 py-2.5 text-sm font-mono-tabular font-semibold uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
              />
              {!vehicleId && plateNumber.trim().length >= 3 && (
                <label className="mt-1.5 inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveNewVehicle}
                    onChange={(e) => setSaveNewVehicle(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Simpan plat ini ke Master Kendaraan untuk transaksi berikutnya
                </label>
              )}
            </div>

            {/* Vehicle Type */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Jenis Kendaraan *
              </label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
              >
                {VEHICLE_TYPES.map((vt) => (
                  <option key={vt} value={vt}>
                    {vt}
                  </option>
                ))}
              </select>
            </div>

            {/* Driver Master Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Pilih Sopir Terdaftar
              </label>
              <select
                value={driverId}
                onChange={(e) => handleSelectDriver(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
              >
                <option value="">-- Pilih dari Master Sopir --</option>
                {activeDrivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} {d.defaultPlate ? `(${d.defaultPlate})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Driver Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nama Sopir *
              </label>
              <input
                type="text"
                required
                value={driverName}
                onChange={(e) => {
                  setDriverName(e.target.value);
                  setDriverId('');
                }}
                placeholder="Nama lengkap sopir"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
              />
            </div>

            {/* Driver Phone */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nomor HP Sopir
              </label>
              <input
                type="text"
                value={driverPhone}
                onChange={(e) => setDriverPhone(e.target.value)}
                placeholder="08xx-xxxx-xxxx"
                className="w-full px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
              />
            </div>

            {/* Product Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Jenis Muatan *
              </label>
              <select
                value={productId}
                onChange={(e) => {
                  setProductId(e.target.value);
                  if (e.target.value) setCustomProductName('');
                }}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
              >
                <option value="">-- Pilih Jenis Muatan --</option>
                {activeProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.category ? `(${p.category})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Custom Product Input if not in dropdown */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Atau Ketik Muatan Lainnya
              </label>
              <input
                type="text"
                value={selectedProduct ? selectedProduct.name : customProductName}
                disabled={Boolean(selectedProduct)}
                onChange={(e) => setCustomProductName(e.target.value)}
                placeholder="Contoh: Cangkang Sawit / CPO"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
              />
            </div>

            {/* Origin */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Asal Barang
              </label>
              <input
                type="text"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="Lokasi kebun / tambang / gudang asal"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
              />
            </div>

            {/* Destination */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tujuan Barang
              </label>
              <input
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="Pabrik / pelabuhan / gudang tujuan"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
              />
            </div>

            {/* Notes */}
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Keterangan Tambahan
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Nomor DO / surat jalan / catatan khusus (opsional)"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
              />
            </div>
          </div>
        </div>

        {/* Right Summary & Capture Card */}
        <div className="xl:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 sticky top-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-sm font-semibold text-slate-900">Ringkasan Penimbangan 1</h2>
              <Scale className="w-4 h-4 text-[#0F2A4A]" />
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-xs text-slate-500">
                {weighingOrder === 'TARE_FIRST'
                  ? 'Berat Pertama (Akan dicatat sebagai Berat Kosong / Tare)'
                  : 'Berat Pertama (Akan dicatat sebagai Berat Isi / Gross)'}
              </div>
              <div
                className={`text-3xl font-mono-tabular font-bold ${
                  isWeightReady ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                {reading.weightKg !== null && reading.isValid ? formatKg(reading.weightKg) : '--- KG'}
              </div>
              <div className="text-xs font-medium">
                {isWeightReady ? (
                  <span className="text-emerald-700">
                    Indikator STABLE — Siap disimpan sebagai berat tahap pertama
                  </span>
                ) : (
                  <span className="text-amber-700">
                    Menunggu indikator STABLE (minimal {formatKg(minWeight)})
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Operator Aktif</span>
                <span className="font-semibold text-slate-900">{profile?.fullName}</span>
              </div>
              <div className="flex justify-between">
                <span>Status Setelah Simpan</span>
                <span className="font-semibold text-amber-700">PENDING</span>
              </div>
              <div className="flex justify-between">
                <span>Nomor Tiket</span>
                <span className="font-mono-tabular font-semibold text-[#0F2A4A]">
                  Otomatis (WB-YYYYMMDD-XXXX)
                </span>
              </div>
            </div>

            <div className="pt-2 space-y-2.5">
              <button
                type="submit"
                disabled={!isWeightReady || submitting}
                className="w-full flex items-center justify-center gap-2 py-3.5 px-5 text-sm font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Save className="w-4 h-4" />
                Simpan Timbang Pertama
              </button>
              <button
                type="button"
                onClick={resetForm}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Formulir
              </button>
            </div>
          </div>
        </div>
      </form>

      <ConfirmModal
        open={confirmOpen}
        title="Konfirmasi Simpan Timbang Pertama"
        description="Pastikan data kendaraan dan pembacaan berat stabil sudah sesuai sebelum nomor tiket dibuat."
        confirmLabel="Ya, Simpan & Buat Tiket"
        variant="primary"
        loading={submitting}
        onConfirm={handleConfirmSave}
        onCancel={() => setConfirmOpen(false)}
      >
        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500">Kategori / Pihak</span>
            <span className="font-semibold text-slate-900">
              {category} — {resolvedPartyName}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Plat / Jenis</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {sanitizePlate(plateNumber)} ({vehicleType})
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Sopir / Muatan</span>
            <span className="font-semibold text-slate-900">
              {driverName} · {resolvedProductName}
            </span>
          </div>
          <div className="flex justify-between pt-2 border-t border-slate-200 text-sm">
            <span className="font-semibold text-slate-700">
              Berat Pertama ({weighingOrder === 'TARE_FIRST' ? 'Kosong' : 'Isi'})
            </span>
            <span className="font-mono-tabular font-bold text-emerald-700">
              {formatKg(reading.weightKg)}
            </span>
          </div>
        </div>
      </ConfirmModal>
    </div>
  );
}
