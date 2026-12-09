import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Printer, Scale, Search, Truck } from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { LiveWeightPanel } from '../components/LiveWeightPanel';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useScale } from '../contexts/ScaleContext';
import { formatJakartaDateTime, formatKg } from '../lib/formatters';
import { NavPage, WeighingTransaction } from '../types/weighbridge';

interface SecondWeighPageProps {
  preselectedTicket?: string | null;
  onClearPreselected: () => void;
  onNavigate: (page: NavPage) => void;
  onPrintTicket: (tx: WeighingTransaction) => void;
}

export function SecondWeighPage({
  preselectedTicket,
  onClearPreselected,
  onNavigate,
  onPrintTicket,
}: SecondWeighPageProps) {
  const { profile, canAccessPage } = useAuth();
  const { pendingTransactions, weighingSettings, completeSecondWeigh } = useData();
  const { reading } = useScale();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTicketNum, setSelectedTicketNum] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completedTx, setCompletedTx] = useState<WeighingTransaction | null>(null);

  useEffect(() => {
    if (preselectedTicket) {
      setSelectedTicketNum(preselectedTicket);
      onClearPreselected();
    }
  }, [onClearPreselected, preselectedTicket]);

  const filteredPending = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return pendingTransactions;
    return pendingTransactions.filter(
      (tx) =>
        tx.ticketNumber.toLowerCase().includes(q) ||
        tx.plateNumber.toLowerCase().includes(q) ||
        tx.driverName.toLowerCase().includes(q) ||
        tx.partyName.toLowerCase().includes(q) ||
        tx.productName.toLowerCase().includes(q)
    );
  }, [pendingTransactions, searchQuery]);

  const selectedTx = useMemo(
    () => pendingTransactions.find((tx) => tx.ticketNumber === selectedTicketNum) || null,
    [pendingTransactions, selectedTicketNum]
  );

  useEffect(() => {
    if (selectedTx) {
      setNotes(selectedTx.notes || '');
      setError(null);
    }
  }, [selectedTx?.ticketNumber]);

  const minWeight = weighingSettings.minValidWeightKg || 100;
  const isWeightReady =
    reading.isValid &&
    reading.isStable &&
    reading.weightKg !== null &&
    reading.weightKg >= minWeight &&
    reading.source !== null;

  // Live calculation preview of Tare, Gross, and Net based on weighingOrder
  const weightCalc = useMemo(() => {
    if (!selectedTx) return null;
    const firstKg = selectedTx.firstWeightKg;
    const secondKg = reading.isValid && reading.weightKg !== null ? reading.weightKg : null;

    if (secondKg === null) {
      return {
        tareKg: selectedTx.weighingOrder === 'TARE_FIRST' ? firstKg : null,
        grossKg: selectedTx.weighingOrder === 'GROSS_FIRST' ? firstKg : null,
        netKg: null,
        invalidNegative: false,
      };
    }

    const tareKg = selectedTx.weighingOrder === 'TARE_FIRST' ? firstKg : secondKg;
    const grossKg = selectedTx.weighingOrder === 'GROSS_FIRST' ? firstKg : secondKg;
    const netKg = grossKg - tareKg;
    return {
      tareKg,
      grossKg,
      netKg,
      invalidNegative: netKg < 0,
    };
  }, [reading.isValid, reading.weightKg, selectedTx]);

  const handleRequestSave = () => {
    setError(null);
    if (!selectedTx) {
      setError('Pilih transaksi pending yang sesuai terlebih dahulu.');
      return;
    }
    if (!isWeightReady || reading.weightKg === null) {
      setError(
        `Indikator timbangan belum STABLE atau berat di bawah batas minimum (${formatKg(minWeight)}).`
      );
      return;
    }
    if (weightCalc?.invalidNegative) {
      setError(
        `Berat isi (${formatKg(weightCalc.grossKg)}) lebih kecil dari berat kosong (${formatKg(weightCalc.tareKg)}). Pastikan truk sudah sesuai dengan urutan penimbangan (${selectedTx.weighingOrder === 'TARE_FIRST' ? 'Kosong → Isi' : 'Isi → Kosong'}).`
      );
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmComplete = async () => {
    if (!selectedTx || !isWeightReady || reading.weightKg === null || !reading.source) {
      setError('Pembacaan indikator tidak stabil saat akan disimpan. Tunggu hingga STABLE.');
      setConfirmOpen(false);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await completeSecondWeigh({
        ticketNumber: selectedTx.ticketNumber,
        secondWeightKg: reading.weightKg,
        secondWeightSource: reading.source,
        secondWeightRaw: reading.rawFrame,
        notes,
      });
      setCompletedTx(result);
      setSelectedTicketNum('');
      setConfirmOpen(false);
      onPrintTicket(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyelesaikan Timbang Kedua.');
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Timbang Kedua (Keluar)</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Pilih nomor tiket atau plat nomor dari daftar pending, baca berat stabil kedua, dan hitung
            berat bersih secara atomik
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('first-weigh')}
          className="px-4 py-2 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors whitespace-nowrap"
        >
          + Timbang Pertama Baru
        </button>
      </div>

      {/* Live Weight Display */}
      <LiveWeightPanel
        compact
        onOpenSettings={canAccessPage('scale-settings') ? () => onNavigate('scale-settings') : undefined}
      />

      {completedTx && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold text-emerald-950">
                Transaksi <span className="font-mono-tabular">{completedTx.ticketNumber}</span> Selesai (COMPLETED)
              </div>
              <p className="text-xs text-emerald-800 mt-0.5">
                {completedTx.plateNumber} · Kosong: {formatKg(completedTx.tareWeightKg)} · Isi:{' '}
                {formatKg(completedTx.grossWeightKg)} ·{' '}
                <strong>Berat Bersih: {formatKg(completedTx.netWeightKg)}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onPrintTicket(completedTx)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Buka Tiket
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-sm text-red-800">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Live Pending Queue Selector */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Antrian Pending ({pendingTransactions.length})
              </h2>
              <span className="text-xs text-slate-500">Pilih kendaraan yang kembali</span>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nomor tiket, plat nomor, sopir..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
            {filteredPending.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                {pendingTransactions.length === 0
                  ? 'Tidak ada transaksi pending saat ini.'
                  : 'Tidak ada transaksi pending yang cocok dengan pencarian.'}
              </div>
            ) : (
              filteredPending.map((tx) => {
                const active = tx.ticketNumber === selectedTicketNum;
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => setSelectedTicketNum(tx.ticketNumber)}
                    className={`w-full text-left p-4 transition-colors ${
                      active ? 'bg-[#0F2A4A] text-white' : 'hover:bg-slate-50 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono-tabular font-bold text-sm ${
                          active ? 'text-emerald-300' : 'text-[#0F2A4A]'
                        }`}
                      >
                        {tx.ticketNumber}
                      </span>
                      <span
                        className={`font-mono-tabular font-bold text-sm ${
                          active ? 'text-white' : 'text-slate-900'
                        }`}
                      >
                        {tx.plateNumber}
                      </span>
                    </div>
                    <div className={`mt-1 text-xs font-medium ${active ? 'text-slate-100' : 'text-slate-700'}`}>
                      {tx.partyName} · {tx.productName}
                    </div>
                    <div
                      className={`mt-1.5 flex items-center justify-between text-xs ${
                        active ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      <span>
                        Sopir: {tx.driverName} · {tx.weighingOrder === 'TARE_FIRST' ? 'Kosong → Isi' : 'Isi → Kosong'}
                      </span>
                      <span className="font-mono-tabular font-semibold">
                        B1: {formatKg(tx.firstWeightKg)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Selected Transaction Verification & Net Weight Calculation */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          {!selectedTx ? (
            <div className="h-full min-h-[380px] flex flex-col items-center justify-center text-center p-6">
              <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                <Truck className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-slate-900">
                Pilih Transaksi Pending di Sebelah Kiri
              </h3>
              <p className="text-sm text-slate-500 max-w-md mt-1">
                Cari berdasarkan nomor tiket (misal WB-20261209-0001) atau plat nomor kendaraan.
                Data timbang pertama akan dimuat otomatis dan dikunci agar tidak tertukar.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <div className="text-xs font-semibold text-slate-500">Nomor Tiket Terpilih (Terkunci)</div>
                  <div className="text-xl font-mono-tabular font-bold text-[#0F2A4A]">
                    {selectedTx.ticketNumber}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xl font-mono-tabular font-bold text-slate-900">
                    {selectedTx.plateNumber}
                  </div>
                  <div className="text-xs text-slate-500">
                    {selectedTx.vehicleType} ·{' '}
                    {selectedTx.weighingOrder === 'TARE_FIRST'
                      ? 'Kosong Dahulu → Isi'
                      : 'Isi Dahulu → Kosong'}
                  </div>
                </div>
              </div>

              {/* Locked First Weighing Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm">
                <LockedInfo label="Kategori" value={selectedTx.category} />
                <LockedInfo label="Supplier / Customer" value={selectedTx.partyName} />
                <LockedInfo label="Nama Sopir" value={selectedTx.driverName} />
                <LockedInfo label="Jenis Muatan" value={selectedTx.productName} />
                <LockedInfo label="Asal Barang" value={selectedTx.origin || '-'} />
                <LockedInfo label="Tujuan Barang" value={selectedTx.destination || '-'} />
                <LockedInfo
                  label="Waktu Timbang 1"
                  value={formatJakartaDateTime(selectedTx.firstWeighAt)}
                  mono
                />
                <LockedInfo label="Operator Timbang 1" value={selectedTx.operator1Name} />
              </div>

              {/* Live Two-Stage Calculation Panel */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="text-xs text-slate-500">Berat Kosong (Tare)</div>
                  <div className="mt-1 text-xl font-mono-tabular font-bold text-slate-900">
                    {formatKg(weightCalc?.tareKg)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {selectedTx.weighingOrder === 'TARE_FIRST' ? 'Dari Timbang 1' : 'Dari Timbang 2 (Live)'}
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-500">Berat Isi (Gross)</div>
                  <div className="mt-1 text-xl font-mono-tabular font-bold text-slate-900">
                    {formatKg(weightCalc?.grossKg)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {selectedTx.weighingOrder === 'GROSS_FIRST' ? 'Dari Timbang 1' : 'Dari Timbang 2 (Live)'}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-emerald-700">Berat Bersih (Netto)</div>
                  <div
                    className={`mt-1 text-2xl font-mono-tabular font-bold ${
                      weightCalc?.invalidNegative ? 'text-red-600' : 'text-emerald-700'
                    }`}
                  >
                    {weightCalc?.netKg !== null && weightCalc?.netKg !== undefined
                      ? formatKg(weightCalc.netKg)
                      : '--- KG'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Isi − Kosong</div>
                </div>
              </div>

              {weightCalc?.invalidNegative && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  Peringatan: Berat isi tidak boleh lebih kecil dari berat kosong. Periksa kembali kendaraan
                  di atas platform timbangan.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Catatan Tambahan (Opsional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Catatan tambahan saat timbang kedua"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200">
                <div className="text-xs text-slate-500">
                  Operator Timbang 2: <strong className="text-slate-900">{profile?.fullName}</strong>
                </div>
                <button
                  type="button"
                  onClick={handleRequestSave}
                  disabled={!isWeightReady || Boolean(weightCalc?.invalidNegative) || submitting}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <Scale className="w-4 h-4" />
                  Simpan Timbang Kedua &amp; Selesaikan
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmOpen}
        title="Konfirmasi Penyelesaian Timbang Kedua"
        description={`Selesaikan transaksi ${selectedTx?.ticketNumber}? Status akan berubah menjadi COMPLETED secara permanen dan tiket siap dicetak.`}
        confirmLabel="Ya, Selesaikan & Cetak Tiket"
        variant="success"
        loading={submitting}
        onConfirm={handleConfirmComplete}
        onCancel={() => setConfirmOpen(false)}
      >
        {selectedTx && weightCalc && (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Nomor Tiket / Plat</span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {selectedTx.ticketNumber} · {selectedTx.plateNumber}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Berat Kosong (Tare)</span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {formatKg(weightCalc.tareKg)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Berat Isi (Gross)</span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {formatKg(weightCalc.grossKg)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-200 text-sm">
              <span className="font-bold text-emerald-900">BERAT BERSIH (NETTO)</span>
              <span className="font-mono-tabular font-bold text-emerald-700">
                {formatKg(weightCalc.netKg)}
              </span>
            </div>
          </div>
        )}
      </ConfirmModal>
    </div>
  );
}

function LockedInfo({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-1.5 border-b border-slate-100">
      <span className="text-xs text-slate-500">{label}</span>
      <span className={`text-right font-medium text-slate-900 ${mono ? 'font-mono-tabular text-xs' : ''}`}>
        {value}
      </span>
    </div>
  );
}
