import React, { useMemo, useState } from 'react';
import { Eye, Printer, Scale, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { formatJakartaDate, formatJakartaTime, formatKg } from '../lib/formatters';
import { StatusText } from './DashboardPage';
import { TransactionCategory, TransactionStatus, WeighingTransaction } from '../types/weighbridge';

interface TransactionsPageProps {
  mode: 'pending' | 'transactions' | 'history';
  onSelectSecondWeigh: (tx: WeighingTransaction) => void;
  onInspectTransaction: (tx: WeighingTransaction) => void;
  onPrintTicket: (tx: WeighingTransaction) => void;
}

export function TransactionsPage({
  mode,
  onSelectSecondWeigh,
  onInspectTransaction,
  onPrintTicket,
}: TransactionsPageProps) {
  const { canAccessPage } = useAuth();
  const { pendingTransactions, transactions } = useData();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TransactionStatus>(
    mode === 'pending' ? 'PENDING' : mode === 'history' ? 'COMPLETED' : 'ALL'
  );
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | TransactionCategory>('ALL');
  const [operatorFilter, setOperatorFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const sourceList = mode === 'pending' ? pendingTransactions : transactions;

  const uniqueOperators = useMemo(() => {
    const names = new Set<string>();
    transactions.forEach((t) => {
      if (t.operator1Name) names.add(t.operator1Name);
      if (t.operator2Name) names.add(t.operator2Name);
    });
    return Array.from(names).sort();
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sourceList.filter((tx) => {
      if (mode === 'pending' && tx.status !== 'PENDING') return false;
      if (mode === 'history' && statusFilter !== 'ALL' && tx.status !== statusFilter) return false;
      if (mode === 'transactions' && statusFilter !== 'ALL' && tx.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && tx.category !== categoryFilter) return false;
      if (
        operatorFilter !== 'ALL' &&
        tx.operator1Name !== operatorFilter &&
        tx.operator2Name !== operatorFilter
      ) {
        return false;
      }
      if (dateFrom && tx.dateKey < dateFrom) return false;
      if (dateTo && tx.dateKey > dateTo) return false;

      if (!q) return true;
      return (
        tx.ticketNumber.toLowerCase().includes(q) ||
        tx.plateNumber.toLowerCase().includes(q) ||
        tx.driverName.toLowerCase().includes(q) ||
        tx.partyName.toLowerCase().includes(q) ||
        tx.productName.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, dateFrom, dateTo, mode, operatorFilter, search, sourceList, statusFilter]);

  const titleMap = {
    pending: {
      title: 'Data Transaksi Pending',
      sub: 'Daftar kendaraan yang telah menyelesaikan timbang pertama dan menunggu timbang kedua',
    },
    transactions: {
      title: 'Semua Transaksi Timbangan',
      sub: 'Seluruh data penimbangan aktif, selesai, maupun dibatalkan beserta pencarian dan filter lengkap',
    },
    history: {
      title: 'Riwayat Tiket Timbangan',
      sub: 'Arsip nomor tiket untuk pengecekan detail transaksi dan cetak ulang resmi',
    },
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{titleMap[mode].title}</h1>
        <p className="text-sm text-slate-500 mt-0.5">{titleMap[mode].sub}</p>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3">
        <div className="xl:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari no. tiket, plat, sopir, supplier/customer, muatan..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
          />
        </div>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="Dari tanggal"
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
        />

        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="Sampai tanggal"
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
        />

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | TransactionCategory)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="ALL">Semua Kategori</option>
          <option value="SUPPLIER">Supplier</option>
          <option value="CUSTOMER">Customer</option>
        </select>

        {mode === 'pending' ? (
          <select
            value={operatorFilter}
            onChange={(e) => setOperatorFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Semua Operator</option>
            {uniqueOperators.map((op) => (
              <option key={op} value={op}>
                {op}
              </option>
            ))}
          </select>
        ) : (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TransactionStatus)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Semua Status</option>
            <option value="PENDING">PENDING</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
        )}
      </div>

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Menampilkan <strong className="text-slate-900">{filtered.length}</strong> transaksi
          </span>
          {(search || dateFrom || dateTo || categoryFilter !== 'ALL' || operatorFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDateFrom('');
                setDateTo('');
                setCategoryFilter('ALL');
                setOperatorFilter('ALL');
                setStatusFilter(mode === 'pending' ? 'PENDING' : 'ALL');
              }}
              className="text-[#0F2A4A] font-semibold hover:underline"
            >
              Reset Filter
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="text-left py-3 px-4 font-semibold">Nomor Tiket</th>
                <th className="text-left py-3 px-4 font-semibold">Tanggal / Jam</th>
                <th className="text-left py-3 px-4 font-semibold">Plat Nomor</th>
                <th className="text-left py-3 px-4 font-semibold">Supplier / Customer</th>
                <th className="text-left py-3 px-4 font-semibold">Sopir &amp; Muatan</th>
                <th className="text-right py-3 px-4 font-semibold">Kosong</th>
                <th className="text-right py-3 px-4 font-semibold">Isi</th>
                <th className="text-right py-3 px-4 font-semibold">Bersih</th>
                <th className="text-left py-3 px-4 font-semibold">Status</th>
                <th className="text-right py-3 px-4 font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-sm text-slate-500">
                    Tidak ada transaksi ditemukan.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0F2A4A] whitespace-nowrap">
                      <div>{tx.ticketNumber}</div>
                      {tx.printCount > 0 && (
                        <div className="text-[11px] font-normal text-slate-400">
                          Cetak: {tx.printCount}x
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="text-xs font-medium text-slate-900">
                        {formatJakartaDate(tx.firstWeighAt || tx.createdAt)}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-slate-500">
                        T1: {formatJakartaTime(tx.firstWeighAt).replace(' WIB', '')}
                        {tx.secondWeighAt
                          ? ` · T2: ${formatJakartaTime(tx.secondWeighAt).replace(' WIB', '')}`
                          : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono-tabular font-semibold text-slate-900">{tx.plateNumber}</div>
                      <div className="text-xs text-slate-500">{tx.vehicleType}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{tx.partyName}</div>
                      <div className="text-xs text-slate-500">{tx.category}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800">{tx.productName}</div>
                      <div className="text-xs text-slate-500">Sopir: {tx.driverName}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                      {formatKg(tx.tareWeightKg, false)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                      {formatKg(tx.grossWeightKg, false)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-bold text-emerald-700 whitespace-nowrap">
                      {formatKg(tx.netWeightKg, false)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText status={tx.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {tx.status === 'PENDING' && canAccessPage('second-weigh') && (
                          <button
                            type="button"
                            onClick={() => onSelectSecondWeigh(tx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition-colors"
                          >
                            <Scale className="w-3.5 h-3.5" />
                            Timbang 2
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onInspectTransaction(tx)}
                          className="p-1.5 text-slate-500 hover:text-[#0F2A4A] rounded-md"
                          title="Detail & Koreksi"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintTicket(tx)}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 rounded-md"
                          title={tx.printCount > 0 ? 'Cetak Ulang Tiket' : 'Cetak Tiket'}
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
