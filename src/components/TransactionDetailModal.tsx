import React, { useState } from 'react';
import { Ban, Edit3, Printer, Scale, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { formatJakartaDateTime, formatKg } from '../lib/formatters';
import { VEHICLE_TYPES, WeighingTransaction } from '../types/weighbridge';
import { ConfirmModal } from './ConfirmModal';

interface TransactionDetailModalProps {
  transaction: WeighingTransaction | null;
  onClose: () => void;
  onPrintTicket: (tx: WeighingTransaction) => void;
  onContinueSecondWeigh?: (tx: WeighingTransaction) => void;
}

export function TransactionDetailModal({
  transaction,
  onClose,
  onPrintTicket,
  onContinueSecondWeigh,
}: TransactionDetailModalProps) {
  const { hasRole } = useAuth();
  const { cancelTransaction, correctTransaction } = useData();
  const canSupervise = hasRole('SUPER_ADMIN', 'ADMIN', 'SUPERVISOR');

  const [mode, setMode] = useState<'VIEW' | 'CANCEL' | 'CORRECT'>('VIEW');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Correction draft fields
  const [editPartyName, setEditPartyName] = useState('');
  const [editPlate, setEditPlate] = useState('');
  const [editVehicleType, setEditVehicleType] = useState('');
  const [editDriver, setEditDriver] = useState('');
  const [editProduct, setEditProduct] = useState('');
  const [editOrigin, setEditOrigin] = useState('');
  const [editDestination, setEditDestination] = useState('');
  const [editFirstKg, setEditFirstKg] = useState('');
  const [editSecondKg, setEditSecondKg] = useState('');
  const [editNotes, setEditNotes] = useState('');

  if (!transaction) return null;

  const openCorrectMode = () => {
    setEditPartyName(transaction.partyName);
    setEditPlate(transaction.plateNumber);
    setEditVehicleType(transaction.vehicleType);
    setEditDriver(transaction.driverName);
    setEditProduct(transaction.productName);
    setEditOrigin(transaction.origin || '');
    setEditDestination(transaction.destination || '');
    setEditFirstKg(String(transaction.firstWeightKg));
    setEditSecondKg(transaction.secondWeightKg ? String(transaction.secondWeightKg) : '');
    setEditNotes(transaction.notes || '');
    setReason('');
    setError(null);
    setMode('CORRECT');
  };

  const openCancelMode = () => {
    setReason('');
    setError(null);
    setMode('CANCEL');
  };

  const handleConfirmAction = async () => {
    setSubmitting(true);
    setError(null);
    try {
      if (mode === 'CANCEL') {
        await cancelTransaction(transaction.ticketNumber, reason);
      } else if (mode === 'CORRECT') {
        const b1 = parseInt(editFirstKg, 10);
        const b2 = transaction.status === 'COMPLETED' ? parseInt(editSecondKg, 10) : null;
        if (Number.isNaN(b1) || b1 <= 0) throw new Error('Berat pertama tidak valid.');
        if (transaction.status === 'COMPLETED' && (b2 === null || Number.isNaN(b2) || b2 <= 0)) {
          throw new Error('Berat kedua tidak valid.');
        }
        await correctTransaction(
          transaction.ticketNumber,
          {
            partyName: editPartyName,
            plateNumber: editPlate,
            vehicleType: editVehicleType,
            driverName: editDriver,
            productName: editProduct,
            origin: editOrigin,
            destination: editDestination,
            firstWeightKg: b1,
            secondWeightKg: b2,
            notes: editNotes,
          },
          reason
        );
      }
      setConfirmOpen(false);
      setMode('VIEW');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan.');
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 overflow-y-auto no-print"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-4 bg-slate-50 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Detail Transaksi ·{' '}
              <span className="font-mono-tabular text-[#0F2A4A]">{transaction.ticketNumber}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {transaction.category} · {transaction.status} · Dicetak {transaction.printCount}x
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {error}
            </div>
          )}

          {mode === 'VIEW' && (
            <>
              {/* Weight Summary Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="text-xs text-slate-500">Berat Kosong (Tare)</div>
                  <div className="mt-1 text-xl font-mono-tabular font-bold text-slate-900">
                    {formatKg(transaction.tareWeightKg)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Berat Isi (Gross)</div>
                  <div className="mt-1 text-xl font-mono-tabular font-bold text-slate-900">
                    {formatKg(transaction.grossWeightKg)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-emerald-700 font-medium">Berat Bersih (Netto)</div>
                  <div className="mt-1 text-xl font-mono-tabular font-bold text-emerald-700">
                    {formatKg(transaction.netWeightKg)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-sm">
                <FieldRow label="Nomor Tiket" value={transaction.ticketNumber} mono />
                <FieldRow label="Status" value={transaction.status} />
                <FieldRow label="Kategori" value={transaction.category} />
                <FieldRow label="Supplier / Customer" value={transaction.partyName} />
                <FieldRow label="Plat Nomor" value={transaction.plateNumber} mono />
                <FieldRow label="Jenis Kendaraan" value={transaction.vehicleType} />
                <FieldRow label="Nama Sopir" value={transaction.driverName} />
                <FieldRow label="Nomor HP Sopir" value={transaction.driverPhone || '-'} mono />
                <FieldRow label="Jenis Muatan" value={transaction.productName} />
                <FieldRow
                  label="Urutan Timbang"
                  value={
                    transaction.weighingOrder === 'TARE_FIRST'
                      ? 'Kosong → Isi'
                      : 'Isi → Kosong'
                  }
                />
                <FieldRow label="Asal Barang" value={transaction.origin || '-'} />
                <FieldRow label="Tujuan Barang" value={transaction.destination || '-'} />
                <FieldRow
                  label="Waktu Timbang 1"
                  value={formatJakartaDateTime(transaction.firstWeighAt)}
                  mono
                />
                <FieldRow
                  label="Waktu Timbang 2"
                  value={formatJakartaDateTime(transaction.secondWeighAt)}
                  mono
                />
                <FieldRow label="Operator Timbang 1" value={transaction.operator1Name} />
                <FieldRow label="Operator Timbang 2" value={transaction.operator2Name || '-'} />
                <FieldRow label="Sumber Berat 1" value={transaction.firstWeightSource} mono />
                <FieldRow label="Sumber Berat 2" value={transaction.secondWeightSource || '-'} mono />
              </div>

              {transaction.notes && (
                <div className="text-sm bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                  <span className="text-xs font-semibold text-slate-500 block mb-1">Keterangan</span>
                  <span className="text-slate-800">{transaction.notes}</span>
                </div>
              )}

              {transaction.correctionReason && (
                <div className="text-xs bg-amber-50 border border-amber-200 rounded-lg p-3.5 text-amber-900">
                  <strong>Riwayat Koreksi</strong> oleh {transaction.correctedByName} (
                  {formatJakartaDateTime(transaction.correctedAt)}): {transaction.correctionReason}
                </div>
              )}

              {transaction.cancelReason && (
                <div className="text-xs bg-red-50 border border-red-200 rounded-lg p-3.5 text-red-900">
                  <strong>Dibatalkan</strong> oleh {transaction.cancelledByName} (
                  {formatJakartaDateTime(transaction.cancelledAt)}): {transaction.cancelReason}
                </div>
              )}
            </>
          )}

          {mode === 'CANCEL' && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-900">
                Nomor tiket <strong className="font-mono-tabular">{transaction.ticketNumber}</strong>{' '}
                yang dibatalkan tidak akan pernah digunakan ulang dan tetap tersimpan di Audit Log.
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Alasan Pembatalan (Wajib — Persetujuan Supervisor/Admin)
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Contoh: Truk batal muat atas permintaan supplier / kesalahan identifikasi kendaraan"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
                />
              </div>
            </div>
          )}

          {mode === 'CORRECT' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Koreksi transaksi hanya diizinkan untuk <strong>Supervisor / Admin / Super Admin</strong>.
                Data sebelum dan sesudah perubahan akan tercatat otomatis pada Audit Log.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Supplier / Customer
                  </label>
                  <input
                    type="text"
                    value={editPartyName}
                    onChange={(e) => setEditPartyName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Plat Nomor</label>
                  <input
                    type="text"
                    value={editPlate}
                    onChange={(e) => setEditPlate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Jenis Kendaraan
                  </label>
                  <select
                    value={editVehicleType}
                    onChange={(e) => setEditVehicleType(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {VEHICLE_TYPES.map((vt) => (
                      <option key={vt} value={vt}>
                        {vt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nama Sopir</label>
                  <input
                    type="text"
                    value={editDriver}
                    onChange={(e) => setEditDriver(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Jenis Muatan</label>
                  <input
                    type="text"
                    value={editProduct}
                    onChange={(e) => setEditProduct(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Berat Pertama (KG)
                  </label>
                  <input
                    type="number"
                    value={editFirstKg}
                    onChange={(e) => setEditFirstKg(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                {transaction.status === 'COMPLETED' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Berat Kedua (KG)
                    </label>
                    <input
                      type="number"
                      value={editSecondKg}
                      onChange={(e) => setEditSecondKg(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Asal Barang</label>
                  <input
                    type="text"
                    value={editOrigin}
                    onChange={(e) => setEditOrigin(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tujuan Barang</label>
                  <input
                    type="text"
                    value={editDestination}
                    onChange={(e) => setEditDestination(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Keterangan</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Alasan Koreksi (Wajib)
                </label>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Jelaskan alasan koreksi secara spesifik untuk keperluan audit..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 bg-slate-50 border-t border-slate-200">
          {mode === 'VIEW' ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {canSupervise && transaction.status !== 'CANCELLED' && (
                  <>
                    <button
                      type="button"
                      onClick={openCorrectMode}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Koreksi Transaksi
                    </button>
                    <button
                      type="button"
                      onClick={openCancelMode}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Batalkan Tiket
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                {transaction.status === 'PENDING' && onContinueSecondWeigh && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onContinueSecondWeigh(transaction);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Scale className="w-4 h-4" />
                    Lanjut Timbang Kedua
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onPrintTicket(transaction)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  Cetak Tiket
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setMode('VIEW');
                  setError(null);
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={() => {
                  if (reason.trim().length < 3) {
                    setError('Alasan wajib diisi minimal 3 karakter.');
                    return;
                  }
                  setConfirmOpen(true);
                }}
                className={`px-5 py-2 text-xs font-semibold text-white rounded-lg ${
                  mode === 'CANCEL' ? 'bg-red-600 hover:bg-red-700' : 'bg-[#0F2A4A] hover:bg-[#163A63]'
                }`}
              >
                {mode === 'CANCEL' ? 'Ajukan Pembatalan' : 'Simpan Koreksi'}
              </button>
            </>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmOpen}
        title={mode === 'CANCEL' ? 'Konfirmasi Pembatalan Tiket' : 'Konfirmasi Koreksi Transaksi'}
        description={
          mode === 'CANCEL'
            ? `Anda yakin ingin membatalkan transaksi ${transaction.ticketNumber}? Tindakan ini permanen dan akan tercatat di Audit Log.`
            : `Simpan perubahan koreksi pada transaksi ${transaction.ticketNumber}? Data sebelum dan sesudah akan direkam pada Audit Log.`
        }
        confirmLabel={mode === 'CANCEL' ? 'Ya, Batalkan Tiket' : 'Ya, Simpan Koreksi'}
        variant={mode === 'CANCEL' ? 'danger' : 'primary'}
        loading={submitting}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}

function FieldRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 border-b border-slate-100">
      <span className="text-xs text-slate-500">{label}</span>
      <span className={`text-right font-medium text-slate-900 ${mono ? 'font-mono-tabular' : ''}`}>
        {value}
      </span>
    </div>
  );
}
