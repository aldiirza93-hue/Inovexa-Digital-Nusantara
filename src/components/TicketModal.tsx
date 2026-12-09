import React, { useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { formatJakartaDate, formatJakartaTime, formatKg } from '../lib/formatters';
import { downloadTicketPdf } from '../lib/ticketExport';
import { DEFAULT_COMPANY_LOGO, PaperSize, WeighingTransaction } from '../types/weighbridge';

interface TicketModalProps {
  transaction: WeighingTransaction | null;
  onClose: () => void;
}

const PAPER_SIZES: { value: PaperSize; label: string }[] = [
  { value: 'A4', label: 'A4 Standar' },
  { value: 'A5', label: 'A5 Landscape' },
  { value: 'THERMAL_80', label: 'Thermal 80 mm' },
  { value: 'THERMAL_58', label: 'Thermal 58 mm' },
];

export function TicketModal({ transaction, onClose }: TicketModalProps) {
  const { weighingSettings, recordTicketPrint } = useData();
  const [paperSize, setPaperSize] = useState<PaperSize>(weighingSettings.defaultPaperSize || 'A5');
  const [downloading, setDownloading] = useState(false);

  if (!transaction) return null;

  const snap = transaction.companySnapshot;
  const isThermal = paperSize === 'THERMAL_58' || paperSize === 'THERMAL_80';
  const isReprint = transaction.printCount > 0;

  const handlePrint = async () => {
    try {
      await recordTicketPrint(transaction.ticketNumber, isReprint);
    } catch {
      // Proceed to print even if audit count increment fails
    }
    window.print();
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await downloadTicketPdf(transaction, paperSize);
      await recordTicketPrint(transaction.ticketNumber, isReprint);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[94vh] flex flex-col shadow-2xl print-container">
        {/* Top Control Bar (hidden on print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 bg-slate-50 rounded-t-xl no-print">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Preview Tiket Timbangan ·{' '}
              <span className="font-mono-tabular text-[#0F2A4A]">{transaction.ticketNumber}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isReprint
                ? `Cetak ulang (telah dicetak ${transaction.printCount} kali) · Snapshot identitas perusahaan asli dipertahankan`
                : 'Dokumen tiket resmi pertama kali cetak'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {PAPER_SIZES.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setPaperSize(p.value)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    paperSize === p.value
                      ? 'bg-white text-[#0F2A4A] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F2A4A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              {downloading ? 'Menyiapkan PDF...' : 'Download PDF'}
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              {isReprint ? 'Cetak Ulang' : 'Print Tiket'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-800 rounded-lg"
              aria-label="Tutup preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Ticket Canvas */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-100/70 flex justify-center print-container">
          {isThermal ? (
            /* Thermal 58mm / 80mm Receipt Layout */
            <div
              className={`bg-white border border-slate-300 text-slate-900 p-4 font-mono-tabular shadow-sm print-container ${
                paperSize === 'THERMAL_58' ? 'w-[240px] text-[11px]' : 'w-[320px] text-xs'
              }`}
            >
              <div className="text-center border-b border-dashed border-slate-400 pb-3">
                <img
                  src={snap.logoUrl || DEFAULT_COMPANY_LOGO}
                  alt={snap.officialName}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 object-contain mx-auto mb-1.5"
                />
                <div className="font-bold text-sm leading-tight">{snap.officialName}</div>
                <div className="text-[10px] text-slate-600 mt-0.5 leading-snug">
                  {snap.address}
                  {snap.city ? `, ${snap.city}` : ''}
                </div>
                <div className="text-[10px] text-slate-600">Telp: {snap.phone}</div>
                <div className="text-[10px] font-medium text-slate-700 mt-0.5">{snap.siteName}</div>
              </div>

              <div className="text-center py-2.5 border-b border-dashed border-slate-400">
                <div className="font-bold tracking-wide">TIKET TIMBANGAN KENDARAAN</div>
                <div className="text-[10px] text-slate-500">WEIGHBRIDGE TICKET</div>
                <div className="font-bold text-sm mt-1">{transaction.ticketNumber}</div>
                {isReprint && (
                  <div className="text-[10px] font-bold text-slate-700 mt-0.5">
                    [CETAK ULANG #{transaction.printCount + 1}]
                  </div>
                )}
              </div>

              <div className="py-2.5 space-y-1 border-b border-dashed border-slate-400">
                <RowThermal label="Tanggal" value={formatJakartaDate(transaction.firstWeighAt || transaction.createdAt)} />
                <RowThermal label="Kategori" value={transaction.category} />
                <RowThermal
                  label={transaction.category === 'SUPPLIER' ? 'Supplier' : 'Customer'}
                  value={transaction.partyName}
                  bold
                />
                <RowThermal label="Plat Nomor" value={transaction.plateNumber} bold />
                <RowThermal label="Kendaraan" value={transaction.vehicleType} />
                <RowThermal label="Sopir" value={transaction.driverName} />
                <RowThermal label="Muatan" value={transaction.productName} bold />
                {transaction.origin && <RowThermal label="Asal" value={transaction.origin} />}
                {transaction.destination && <RowThermal label="Tujuan" value={transaction.destination} />}
              </div>

              <div className="py-2.5 space-y-1 border-b border-dashed border-slate-400">
                <RowThermal label="Timbang 1" value={formatJakartaTime(transaction.firstWeighAt)} />
                <RowThermal label="Timbang 2" value={formatJakartaTime(transaction.secondWeighAt)} />
                <RowThermal label="Berat Isi" value={formatKg(transaction.grossWeightKg)} bold />
                <RowThermal label="Berat Kosong" value={formatKg(transaction.tareWeightKg)} bold />
                <div className="pt-1.5 mt-1.5 border-t border-slate-900 flex justify-between font-bold text-sm">
                  <span>BERAT BERSIH</span>
                  <span>{formatKg(transaction.netWeightKg)}</span>
                </div>
              </div>

              <div className="py-2.5 space-y-1 text-[10px]">
                <RowThermal label="Status" value={transaction.status} bold />
                <RowThermal label="Operator 1" value={transaction.operator1Name} />
                <RowThermal label="Operator 2" value={transaction.operator2Name || '-'} />
                {transaction.notes && <RowThermal label="Catatan" value={transaction.notes} />}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-4 text-center text-[10px]">
                <div>
                  <div>Sopir</div>
                  <div className="mt-8 border-t border-slate-500 pt-1 truncate">{transaction.driverName}</div>
                </div>
                <div>
                  <div>Operator</div>
                  <div className="mt-8 border-t border-slate-500 pt-1 truncate">
                    {transaction.operator2Name || transaction.operator1Name}
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-2 border-t border-dashed border-slate-400 text-center text-[10px] text-slate-600">
                Penanggung Jawab: {snap.picName}
              </div>
            </div>
          ) : (
            /* A4 / A5 Official Industrial Weighbridge Ticket */
            <div
              className={`bg-white border border-slate-300 text-slate-900 shadow-sm w-full print-container ${
                paperSize === 'A5' ? 'max-w-[740px]' : 'max-w-[820px]'
              }`}
            >
              {/* Official Company Letterhead */}
              <div className="bg-[#0F2A4A] text-white px-7 py-5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-14 h-14 bg-white rounded-lg p-1.5 shrink-0 flex items-center justify-center">
                    <img
                      src={snap.logoUrl || DEFAULT_COMPANY_LOGO}
                      alt={snap.officialName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-lg font-bold tracking-tight leading-tight">{snap.officialName}</h1>
                    <p className="text-xs text-slate-200 mt-0.5 leading-snug">
                      {[snap.address, snap.city, snap.province].filter(Boolean).join(', ')}
                    </p>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Telp: {snap.phone}
                      {snap.email ? ` · Email: ${snap.email}` : ''}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-xs font-semibold text-emerald-300">{snap.siteName}</div>
                  {snap.siteAddress && (
                    <div className="text-[11px] text-slate-300 max-w-[200px] mt-0.5">{snap.siteAddress}</div>
                  )}
                  {isReprint && (
                    <div className="mt-1.5 text-[11px] font-mono-tabular font-semibold text-amber-300">
                      CETAK ULANG #{transaction.printCount + 1}
                    </div>
                  )}
                </div>
              </div>

              <div className="h-1 bg-emerald-600" />

              {/* Ticket Body */}
              <div className="p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                  <div>
                    <div className="text-base font-bold text-[#0F2A4A] tracking-tight">
                      TIKET TIMBANGAN KENDARAAN
                    </div>
                    <div className="text-xs font-medium text-slate-500">WEIGHBRIDGE TICKET</div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-mono-tabular font-bold text-[#0F2A4A]">
                      {transaction.ticketNumber}
                    </div>
                    <div className="text-xs font-semibold text-slate-600">
                      Status: {transaction.status} · Tanggal:{' '}
                      {formatJakartaDate(transaction.firstWeighAt || transaction.createdAt)}
                    </div>
                  </div>
                </div>

                {/* Transaction Details Grid */}
                <div className="grid grid-cols-2 gap-x-8 gap-y-2.5 text-sm">
                  <DetailPair label="Kategori" value={transaction.category} />
                  <DetailPair label="Plat Nomor" value={transaction.plateNumber} mono bold />
                  <DetailPair
                    label={transaction.category === 'SUPPLIER' ? 'Nama Supplier' : 'Nama Customer'}
                    value={transaction.partyName}
                    bold
                  />
                  <DetailPair label="Jenis Kendaraan" value={transaction.vehicleType} />
                  <DetailPair label="Jenis Muatan" value={transaction.productName} bold />
                  <DetailPair label="Nama Sopir" value={transaction.driverName} />
                  <DetailPair label="Asal Barang" value={transaction.origin || '-'} />
                  <DetailPair label="No. HP Sopir" value={transaction.driverPhone || '-'} mono />
                  <DetailPair label="Tujuan Barang" value={transaction.destination || '-'} />
                  <DetailPair
                    label="Urutan Timbang"
                    value={
                      transaction.weighingOrder === 'TARE_FIRST'
                        ? 'Kosong Dahulu → Isi'
                        : 'Isi Dahulu → Kosong'
                    }
                  />
                </div>

                {/* Weight Calculation Table */}
                <div className="border border-slate-300 rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 border-b border-slate-300 text-xs">
                        <th className="text-left py-2.5 px-4 font-semibold">Parameter Penimbangan</th>
                        <th className="text-left py-2.5 px-4 font-semibold">Jam Timbang (WIB)</th>
                        <th className="text-left py-2.5 px-4 font-semibold">Operator</th>
                        <th className="text-right py-2.5 px-4 font-semibold">Berat (KG)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      <tr>
                        <td className="py-2.5 px-4 font-medium text-slate-800">Berat Isi (Gross)</td>
                        <td className="py-2.5 px-4 font-mono-tabular text-slate-600">
                          {transaction.weighingOrder === 'GROSS_FIRST'
                            ? formatJakartaTime(transaction.firstWeighAt)
                            : formatJakartaTime(transaction.secondWeighAt)}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">
                          {transaction.weighingOrder === 'GROSS_FIRST'
                            ? transaction.operator1Name
                            : transaction.operator2Name || '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                          {formatKg(transaction.grossWeightKg)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-medium text-slate-800">Berat Kosong (Tare)</td>
                        <td className="py-2.5 px-4 font-mono-tabular text-slate-600">
                          {transaction.weighingOrder === 'TARE_FIRST'
                            ? formatJakartaTime(transaction.firstWeighAt)
                            : formatJakartaTime(transaction.secondWeighAt)}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">
                          {transaction.weighingOrder === 'TARE_FIRST'
                            ? transaction.operator1Name
                            : transaction.operator2Name || '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                          {formatKg(transaction.tareWeightKg)}
                        </td>
                      </tr>
                      <tr className="bg-emerald-50/80">
                        <td colSpan={3} className="py-3 px-4 font-bold text-emerald-900">
                          BERAT BERSIH (NETTO = BERAT ISI − BERAT KOSONG)
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-lg font-bold text-emerald-800">
                          {formatKg(transaction.netWeightKg)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Notes & Cancellation Info */}
                <div className="text-xs text-slate-600 space-y-1">
                  <div>
                    <span className="font-semibold text-slate-800">Keterangan:</span>{' '}
                    {transaction.notes || '-'}
                  </div>
                  {transaction.status === 'CANCELLED' && (
                    <div className="text-red-700 font-semibold">
                      TRANSAKSI DIBATALKAN oleh {transaction.cancelledByName || '-'} — Alasan:{' '}
                      {transaction.cancelReason || '-'}
                    </div>
                  )}
                </div>

                {/* Signatures & Official Stamp Box */}
                <div className="grid grid-cols-4 gap-5 pt-4 text-center text-xs">
                  <div>
                    <div className="font-semibold text-slate-700">Sopir</div>
                    <div className="mt-14 border-t border-slate-400 pt-1.5 font-medium text-slate-900 truncate">
                      {transaction.driverName}
                    </div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">Operator Timbang</div>
                    <div className="mt-14 border-t border-slate-400 pt-1.5 font-medium text-slate-900 truncate">
                      {transaction.operator2Name || transaction.operator1Name}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Op 1: {transaction.operator1Name}
                    </div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">Penanggung Jawab</div>
                    <div className="mt-14 border-t border-slate-400 pt-1.5 font-medium text-slate-900 truncate">
                      {snap.picName}
                    </div>
                    {snap.picTitle && (
                      <div className="text-[10px] text-slate-500 truncate">{snap.picTitle}</div>
                    )}
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">Kolom Stempel</div>
                    <div className="mt-2 h-[72px] border border-dashed border-slate-300 rounded-md flex items-center justify-center text-[10px] text-slate-400">
                      Stempel Perusahaan
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function RowThermal({ label, value, bold = false }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="text-slate-600 shrink-0">{label}</span>
      <span className={`text-right break-words ${bold ? 'font-bold text-slate-900' : 'text-slate-800'}`}>
        {value || '-'}
      </span>
    </div>
  );
}

function DetailPair({
  label,
  value,
  bold = false,
  mono = false,
}: {
  label: string;
  value: string;
  bold?: boolean;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 pb-1.5">
      <span className="text-xs text-slate-500 shrink-0">{label}</span>
      <span
        className={`text-right ${bold ? 'font-semibold text-slate-900' : 'text-slate-700'} ${
          mono ? 'font-mono-tabular' : ''
        }`}
      >
        {value}
      </span>
    </div>
  );
}
