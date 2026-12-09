import React, { useMemo, useState } from 'react';
import { Download, Eye, FileSpreadsheet, Printer } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import {
  formatJakartaDate,
  formatJakartaTime,
  formatKg,
  formatTon,
  getDateRangeForPreset,
} from '../lib/formatters';
import { exportReportToExcel, exportReportToPdf } from '../lib/ticketExport';
import { StatusText } from './DashboardPage';
import { TransactionStatus, WeighingTransaction } from '../types/weighbridge';

interface ReportsPageProps {
  onInspectTransaction: (tx: WeighingTransaction) => void;
  onPrintTicket: (tx: WeighingTransaction) => void;
}

type DatePreset = 'today' | 'yesterday' | 'week' | 'month' | 'year' | 'all' | 'custom';
type RekapTab = 'transactions' | 'supplier' | 'customer' | 'product' | 'operator';

export function ReportsPage({ onInspectTransaction, onPrintTicket }: ReportsPageProps) {
  const { transactions, companySettings, suppliers, customers, products } = useData();

  const [preset, setPreset] = useState<DatePreset>('month');
  const initialRange = getDateRangeForPreset('month');
  const [dateFrom, setDateFrom] = useState(initialRange.start);
  const [dateTo, setDateTo] = useState(initialRange.end);
  const [supplierFilter, setSupplierFilter] = useState('ALL');
  const [customerFilter, setCustomerFilter] = useState('ALL');
  const [plateFilter, setPlateFilter] = useState('');
  const [driverFilter, setDriverFilter] = useState('');
  const [productFilter, setProductFilter] = useState('ALL');
  const [operatorFilter, setOperatorFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TransactionStatus>('ALL');
  const [activeTab, setActiveTab] = useState<RekapTab>('transactions');
  const [exportingPdf, setExportingPdf] = useState(false);

  const handlePresetChange = (next: DatePreset) => {
    setPreset(next);
    if (next === 'all') {
      setDateFrom('');
      setDateTo('');
    } else if (next !== 'custom') {
      const r = getDateRangeForPreset(next);
      setDateFrom(r.start);
      setDateTo(r.end);
    }
  };

  const uniqueOperators = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((t) => {
      if (t.operator1Name) set.add(t.operator1Name);
      if (t.operator2Name) set.add(t.operator2Name);
    });
    return Array.from(set).sort();
  }, [transactions]);

  const filtered = useMemo(() => {
    const pQuery = plateFilter.trim().toLowerCase();
    const dQuery = driverFilter.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (dateFrom && tx.dateKey < dateFrom) return false;
      if (dateTo && tx.dateKey > dateTo) return false;
      if (supplierFilter !== 'ALL' && (tx.category !== 'SUPPLIER' || tx.partyName !== supplierFilter)) {
        return false;
      }
      if (customerFilter !== 'ALL' && (tx.category !== 'CUSTOMER' || tx.partyName !== customerFilter)) {
        return false;
      }
      if (productFilter !== 'ALL' && tx.productName !== productFilter) return false;
      if (
        operatorFilter !== 'ALL' &&
        tx.operator1Name !== operatorFilter &&
        tx.operator2Name !== operatorFilter
      ) {
        return false;
      }
      if (statusFilter !== 'ALL' && tx.status !== statusFilter) return false;
      if (pQuery && !tx.plateNumber.toLowerCase().includes(pQuery)) return false;
      if (dQuery && !tx.driverName.toLowerCase().includes(dQuery)) return false;
      return true;
    });
  }, [
    customerFilter,
    dateFrom,
    dateTo,
    driverFilter,
    operatorFilter,
    plateFilter,
    productFilter,
    statusFilter,
    supplierFilter,
    transactions,
  ]);

  const summary = useMemo(() => {
    const nonCancelled = filtered.filter((t) => t.status !== 'CANCELLED');
    const completed = filtered.filter((t) => t.status === 'COMPLETED');
    const pending = filtered.filter((t) => t.status === 'PENDING');
    const uniqueVehicles = new Set(nonCancelled.map((t) => t.plateNumber)).size;
    return {
      totalVehicles: uniqueVehicles,
      totalTransactions: filtered.length,
      totalPending: pending.length,
      totalTareKg: completed.reduce((acc, t) => acc + (t.tareWeightKg || 0), 0),
      totalGrossKg: completed.reduce((acc, t) => acc + (t.grossWeightKg || 0), 0),
      totalNetKg: completed.reduce((acc, t) => acc + (t.netWeightKg || 0), 0),
    };
  }, [filtered]);

  const filterSummaryText = useMemo(() => {
    const parts: string[] = [];
    if (dateFrom || dateTo) parts.push(`${dateFrom || '...'} s/d ${dateTo || '...'}`);
    else parts.push('Semua Tanggal');
    if (supplierFilter !== 'ALL') parts.push(`Supplier: ${supplierFilter}`);
    if (customerFilter !== 'ALL') parts.push(`Customer: ${customerFilter}`);
    if (productFilter !== 'ALL') parts.push(`Muatan: ${productFilter}`);
    if (operatorFilter !== 'ALL') parts.push(`Operator: ${operatorFilter}`);
    if (statusFilter !== 'ALL') parts.push(`Status: ${statusFilter}`);
    return parts.join(' | ');
  }, [customerFilter, dateFrom, dateTo, operatorFilter, productFilter, statusFilter, supplierFilter]);

  const buildGrouping = (list: WeighingTransaction[], keyFn: (t: WeighingTransaction) => string) => {
    const map = new Map<string, { count: number; completed: number; tare: number; gross: number; net: number }>();
    list.forEach((t) => {
      if (t.status === 'CANCELLED') return;
      const k = keyFn(t) || '-';
      const cur = map.get(k) || { count: 0, completed: 0, tare: 0, gross: 0, net: 0 };
      cur.count += 1;
      if (t.status === 'COMPLETED') {
        cur.completed += 1;
        cur.tare += t.tareWeightKg || 0;
        cur.gross += t.grossWeightKg || 0;
        cur.net += t.netWeightKg || 0;
      }
      map.set(k, cur);
    });
    return Array.from(map.entries())
      .map(([name, vals]) => ({ name, ...vals }))
      .sort((a, b) => b.net - a.net);
  };

  const supplierRekap = useMemo(
    () => buildGrouping(filtered.filter((t) => t.category === 'SUPPLIER'), (t) => t.partyName),
    [filtered]
  );
  const customerRekap = useMemo(
    () => buildGrouping(filtered.filter((t) => t.category === 'CUSTOMER'), (t) => t.partyName),
    [filtered]
  );
  const productRekap = useMemo(() => buildGrouping(filtered, (t) => t.productName), [filtered]);
  const operatorRekap = useMemo(() => buildGrouping(filtered, (t) => t.operator1Name), [filtered]);

  const handleExportExcel = () => {
    exportReportToExcel(filtered, companySettings, filterSummaryText);
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await exportReportToPdf(filtered, companySettings, filterSummaryText);
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Laporan &amp; Rekapitulasi</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {companySettings.officialName} · Filter periode, rekap per entitas, dan export Excel / PDF
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            EXPORT EXCEL
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exportingPdf}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {exportingPdf ? 'Menyiapkan PDF...' : 'DOWNLOAD PDF'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            PRINT LAPORAN
          </button>
        </div>
      </div>

      {/* Print-Only Official Report Header */}
      <div className="hidden print-only border-b-2 border-[#0F2A4A] pb-3 mb-4">
        <div className="text-lg font-bold text-[#0F2A4A]">{companySettings.officialName}</div>
        <div className="text-xs text-slate-600">
          LAPORAN PENIMBANGAN KENDARAAN · {companySettings.siteName}
        </div>
        <div className="text-xs text-slate-500 mt-0.5">Filter: {filterSummaryText}</div>
      </div>

      {/* Filter Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'today', label: 'Hari Ini' },
              { id: 'yesterday', label: 'Kemarin' },
              { id: 'week', label: 'Minggu Ini' },
              { id: 'month', label: 'Bulan Ini' },
              { id: 'year', label: 'Tahun Ini' },
              { id: 'all', label: 'Semua Waktu' },
              { id: 'custom', label: 'Rentang Custom' },
            ] as { id: DatePreset; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handlePresetChange(item.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                preset === item.id
                  ? 'bg-[#0F2A4A] text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Dari Tanggal</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPreset('custom');
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Sampai Tanggal</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPreset('custom');
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Supplier</label>
            <select
              value={supplierFilter}
              onChange={(e) => {
                setSupplierFilter(e.target.value);
                if (e.target.value !== 'ALL') setCustomerFilter('ALL');
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Supplier</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Customer</label>
            <select
              value={customerFilter}
              onChange={(e) => {
                setCustomerFilter(e.target.value);
                if (e.target.value !== 'ALL') setSupplierFilter('ALL');
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Plat Nomor</label>
            <input
              type="text"
              value={plateFilter}
              onChange={(e) => setPlateFilter(e.target.value)}
              placeholder="Filter plat..."
              className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Nama Sopir</label>
            <input
              type="text"
              value={driverFilter}
              onChange={(e) => setDriverFilter(e.target.value)}
              placeholder="Filter sopir..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Jenis Muatan</label>
            <select
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Muatan</option>
              {products.map((p) => (
                <option key={p.id} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Operator</label>
              <select
                value={operatorFilter}
                onChange={(e) => setOperatorFilter(e.target.value)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">Semua</option>
                {uniqueOperators.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Status</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TransactionStatus)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">Semua</option>
                <option value="COMPLETED">COMPLETED</option>
                <option value="PENDING">PENDING</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Summary Rekap Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <SummaryMetric label="Total Kendaraan" value={String(summary.totalVehicles)} sub="Plat unik" />
        <SummaryMetric label="Total Transaksi" value={String(summary.totalTransactions)} sub="Sesuai filter" />
        <SummaryMetric label="Total Pending" value={String(summary.totalPending)} sub="Belum selesai" />
        <SummaryMetric
          label="Total Berat Kosong"
          value={formatKg(summary.totalTareKg, false)}
          sub={`KG · ${formatTon(summary.totalTareKg)}`}
        />
        <SummaryMetric
          label="Total Berat Isi"
          value={formatKg(summary.totalGrossKg, false)}
          sub={`KG · ${formatTon(summary.totalGrossKg)}`}
        />
        <SummaryMetric
          label="Total Berat Bersih"
          value={formatKg(summary.totalNetKg, false)}
          sub={`KG · ${formatTon(summary.totalNetKg)}`}
          highlight
        />
      </div>

      {/* Rekap View Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center gap-1 p-2 bg-slate-50 border-b border-slate-200 no-print">
          {(
            [
              { id: 'transactions', label: `Daftar Transaksi (${filtered.length})` },
              { id: 'supplier', label: `Rekap per Supplier (${supplierRekap.length})` },
              { id: 'customer', label: `Rekap per Customer (${customerRekap.length})` },
              { id: 'product', label: `Rekap per Jenis Muatan (${productRekap.length})` },
              { id: 'operator', label: `Rekap per Operator (${operatorRekap.length})` },
            ] as { id: RekapTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-white text-[#0F2A4A] shadow-sm border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          {activeTab === 'transactions' ? (
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="text-left py-3 px-3 font-semibold">No</th>
                  <th className="text-left py-3 px-3 font-semibold">Nomor Tiket</th>
                  <th className="text-left py-3 px-3 font-semibold">Tanggal</th>
                  <th className="text-left py-3 px-3 font-semibold">Jam 1 / Jam 2</th>
                  <th className="text-left py-3 px-3 font-semibold">Pihak</th>
                  <th className="text-left py-3 px-3 font-semibold">Plat / Sopir</th>
                  <th className="text-left py-3 px-3 font-semibold">Muatan</th>
                  <th className="text-right py-3 px-3 font-semibold">Kosong</th>
                  <th className="text-right py-3 px-3 font-semibold">Isi</th>
                  <th className="text-right py-3 px-3 font-semibold">Bersih</th>
                  <th className="text-left py-3 px-3 font-semibold">Operator</th>
                  <th className="text-left py-3 px-3 font-semibold">Status</th>
                  <th className="text-right py-3 px-3 font-semibold no-print">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-12 text-center text-sm text-slate-500">
                      Tidak ada data transaksi pada filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  filtered.map((tx, idx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono-tabular text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-mono-tabular font-semibold text-[#0F2A4A] whitespace-nowrap">
                        {tx.ticketNumber}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {formatJakartaDate(tx.firstWeighAt || tx.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tabular text-slate-600 whitespace-nowrap">
                        {formatJakartaTime(tx.firstWeighAt).replace(' WIB', '')} /{' '}
                        {formatJakartaTime(tx.secondWeighAt).replace(' WIB', '')}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{tx.partyName}</div>
                        <div className="text-[10px] text-slate-500">{tx.category}</div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono-tabular font-semibold text-slate-900">
                          {tx.plateNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">{tx.driverName}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-800">{tx.productName}</td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular whitespace-nowrap">
                        {formatKg(tx.tareWeightKg, false)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular whitespace-nowrap">
                        {formatKg(tx.grossWeightKg, false)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-bold text-emerald-700 whitespace-nowrap">
                        {formatKg(tx.netWeightKg, false)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        <div>{tx.operator1Name}</div>
                        {tx.operator2Name && tx.operator2Name !== tx.operator1Name && (
                          <div className="text-[10px] text-slate-400">Op2: {tx.operator2Name}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <StatusText status={tx.status} />
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onInspectTransaction(tx)}
                            className="p-1.5 text-slate-500 hover:text-[#0F2A4A] rounded"
                            title="Detail"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onPrintTicket(tx)}
                            className="p-1.5 text-slate-500 hover:text-emerald-700 rounded"
                            title="Cetak Ulang Tiket"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <RekapTable
              label={
                activeTab === 'supplier'
                  ? 'Nama Supplier'
                  : activeTab === 'customer'
                  ? 'Nama Customer'
                  : activeTab === 'product'
                  ? 'Jenis Muatan'
                  : 'Nama Operator'
              }
              rows={
                activeTab === 'supplier'
                  ? supplierRekap
                  : activeTab === 'customer'
                  ? customerRekap
                  : activeTab === 'product'
                  ? productRekap
                  : operatorRekap
              }
            />
          )}
        </div>
      </div>
    </div>
  );
}

function SummaryMetric({
  label,
  value,
  sub,
  highlight = false,
}: {
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl p-4 border ${
        highlight ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-slate-200'
      }`}
    >
      <div className={`text-xs font-medium ${highlight ? 'text-emerald-800' : 'text-slate-500'}`}>
        {label}
      </div>
      <div
        className={`mt-1.5 text-xl font-bold font-mono-tabular ${
          highlight ? 'text-emerald-800' : 'text-slate-900'
        }`}
      >
        {value}
      </div>
      <div className={`mt-0.5 text-[11px] ${highlight ? 'text-emerald-700' : 'text-slate-400'}`}>
        {sub}
      </div>
    </div>
  );
}

function RekapTable({
  label,
  rows,
}: {
  label: string;
  rows: { name: string; count: number; completed: number; tare: number; gross: number; net: number }[];
}) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
          <th className="text-left py-3 px-4 font-semibold">No</th>
          <th className="text-left py-3 px-4 font-semibold">{label}</th>
          <th className="text-right py-3 px-4 font-semibold">Total Transaksi</th>
          <th className="text-right py-3 px-4 font-semibold">Selesai</th>
          <th className="text-right py-3 px-4 font-semibold">Total Berat Kosong</th>
          <th className="text-right py-3 px-4 font-semibold">Total Berat Isi</th>
          <th className="text-right py-3 px-4 font-semibold">Total Berat Bersih</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.length === 0 ? (
          <tr>
            <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
              Tidak ada data rekap untuk kategori ini.
            </td>
          </tr>
        ) : (
          rows.map((r, i) => (
            <tr key={r.name} className="hover:bg-slate-50/70">
              <td className="py-3 px-4 font-mono-tabular text-slate-500">{i + 1}</td>
              <td className="py-3 px-4 font-semibold text-slate-900">{r.name}</td>
              <td className="py-3 px-4 text-right font-mono-tabular">{r.count}</td>
              <td className="py-3 px-4 text-right font-mono-tabular">{r.completed}</td>
              <td className="py-3 px-4 text-right font-mono-tabular text-slate-600">
                {formatKg(r.tare)}
              </td>
              <td className="py-3 px-4 text-right font-mono-tabular text-slate-600">
                {formatKg(r.gross)}
              </td>
              <td className="py-3 px-4 text-right font-mono-tabular font-bold text-emerald-700">
                {formatKg(r.net)}
              </td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}
