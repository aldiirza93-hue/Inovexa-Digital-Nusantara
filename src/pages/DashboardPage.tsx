import React, { useEffect, useMemo, useState } from 'react';
import {
  ArchiveRestore,
  ArrowRight,
  Clock,
  Database,
  Eye,
  History,
  Printer,
  Scale,
  Truck,
} from 'lucide-react';
import { LiveWeightPanel } from '../components/LiveWeightPanel';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { formatJakartaTime, formatKg, formatTon, getJakartaDateKey } from '../lib/formatters';
import { detectLegacyRootData, LegacyDetectionSummary } from '../lib/legacyMigration';
import {
  DEFAULT_COMPANY_LOGO,
  LEGACY_TENANT_ID,
  NavPage,
  WeighingTransaction,
} from '../types/weighbridge';

interface DashboardPageProps {
  onNavigate: (page: NavPage) => void;
  onSelectSecondWeigh: (tx: WeighingTransaction) => void;
  onInspectTransaction: (tx: WeighingTransaction) => void;
  onPrintTicket: (tx: WeighingTransaction) => void;
}

export function DashboardPage({
  onNavigate,
  onSelectSecondWeigh,
  onInspectTransaction,
  onPrintTicket,
}: DashboardPageProps) {
  const { activeTenant, activeTenantId, canAccessPage, hasRole } = useAuth();
  const {
    companySettings,
    pendingTransactions,
    transactions,
    suppliers,
    customers,
    products,
    loadingData,
    seedInitialMasterData,
  } = useData();

  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);
  const [legacyInfo, setLegacyInfo] = useState<LegacyDetectionSummary | null>(null);

  useEffect(() => {
    if (activeTenantId === LEGACY_TENANT_ID && hasRole('SUPER_ADMIN')) {
      detectLegacyRootData().then(setLegacyInfo).catch(() => {});
    } else {
      setLegacyInfo(null);
    }
  }, [activeTenantId, hasRole]);

  const todayKey = getJakartaDateKey(new Date());

  const stats = useMemo(() => {
    const todayTxs = transactions.filter((t) => t.dateKey === todayKey && t.status !== 'CANCELLED');
    const todayCompleted = todayTxs.filter((t) => t.status === 'COMPLETED');
    const uniquePlatesToday = new Set(todayTxs.map((t) => t.plateNumber)).size;
    const totalNetTodayKg = todayCompleted.reduce((acc, t) => acc + (t.netWeightKg || 0), 0);

    return {
      vehiclesToday: uniquePlatesToday,
      firstWeighToday: todayTxs.length,
      completedToday: todayCompleted.length,
      pendingTotal: pendingTransactions.length,
      netWeightTodayKg: totalNetTodayKg,
      totalSuppliers: suppliers.filter((s) => s.isActive).length,
      totalCustomers: customers.filter((c) => c.isActive).length,
    };
  }, [customers, pendingTransactions.length, suppliers, todayKey, transactions]);

  const latestPrintable = useMemo(
    () => transactions.find((t) => t.status === 'COMPLETED') || transactions[0] || null,
    [transactions]
  );

  const handleSeed = async () => {
    setSeeding(true);
    setSeedMessage(null);
    try {
      const count = await seedInitialMasterData();
      setSeedMessage(
        count > 0
          ? `Berhasil memuat ${count} data master awal (komoditas, supplier, customer, kendaraan, sopir).`
          : 'Data master sudah tersedia di database.'
      );
    } catch (err) {
      setSeedMessage(err instanceof Error ? err.message : 'Gagal memuat data master.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Active Company Identity Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl border border-slate-200 bg-white p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src={companySettings.logoUrl || DEFAULT_COMPANY_LOGO}
              alt={companySettings.officialName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
                {companySettings.officialName}
              </h1>
              {activeTenant?.companyCode && (
                <span className="text-xs font-mono-tabular font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                  {activeTenant.companyCode}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">
              Dashboard Operasional · {companySettings.siteName}
            </p>
          </div>
        </div>

        {/* Quick Operator Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          {canAccessPage('first-weigh') && (
            <button
              type="button"
              onClick={() => onNavigate('first-weigh')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors whitespace-nowrap"
            >
              <Scale className="w-4 h-4" />
              Timbang Pertama
            </button>
          )}
          {canAccessPage('second-weigh') && (
            <button
              type="button"
              onClick={() => onNavigate('second-weigh')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Truck className="w-4 h-4" />
              Timbang Kedua
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('pending')}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Clock className="w-4 h-4" />
            Lihat Pending
          </button>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <History className="w-4 h-4" />
            Lihat Riwayat
          </button>
          <button
            type="button"
            disabled={!latestPrintable}
            onClick={() => latestPrintable && onPrintTicket(latestPrintable)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-40"
          >
            <Printer className="w-4 h-4" />
            Cetak Tiket
          </button>
        </div>
      </div>

      {/* Prominent Live Weight Indicator */}
      <LiveWeightPanel
        onOpenSettings={canAccessPage('scale-settings') ? () => onNavigate('scale-settings') : undefined}
      />

      {/* Non-Destructive Legacy Migration Banner for LEA-0001 */}
      {legacyInfo && legacyInfo.hasLegacyData && !legacyInfo.isAlreadyMigrated && (
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-amber-50 border border-amber-200 rounded-xl">
          <div className="flex items-start gap-3">
            <ArchiveRestore className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold text-amber-950">
                Data Historis PT. LESTARI ENERGI ABADI Terdeteksi ({legacyInfo.counts.transactions} Transaksi)
              </div>
              <p className="text-xs text-amber-900 mt-0.5">
                Buka menu Backup Database untuk mengunduh backup pra-migrasi dan menyalin seluruh data lama ke ruang terisolasi{' '}
                <span className="font-mono-tabular">LEA-0001</span> secara aman tanpa menghapus data lama.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('backup')}
            className="px-4 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg transition-colors whitespace-nowrap"
          >
            Buka Migrasi Aman
          </button>
        </div>
      )}

      {/* Optional One-Time Master Data Bootstrap Banner for Super Admin / Admin when empty */}
      {!loadingData && hasRole('SUPER_ADMIN', 'ADMIN') && products.length === 0 && suppliers.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-white border border-slate-200 rounded-xl">
          <div className="flex items-center gap-3">
            <Database className="w-5 h-5 text-[#0F2A4A] shrink-0" />
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Database Terpusat Siap Digunakan
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Master data masih kosong. Muat data master awal (Kelapa Sawit, CPO, Batu Bara,
                Supplier, Customer, Kendaraan, dan Sopir) agar operator dapat langsung menimbang.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding}
            className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {seeding ? 'Memuat Data...' : 'Muat Data Master Awal'}
          </button>
        </div>
      )}

      {seedMessage && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
          {seedMessage}
        </div>
      )}

      {/* 7 Real-Time KPI Statistics */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3.5">
        <StatCard label="Kendaraan Hari Ini" value={String(stats.vehiclesToday)} sub="Unit unik" />
        <StatCard label="Timbang Pertama" value={String(stats.firstWeighToday)} sub="Hari ini" />
        <StatCard label="Transaksi Selesai" value={String(stats.completedToday)} sub="Hari ini" accent="green" />
        <StatCard label="Transaksi Pending" value={String(stats.pendingTotal)} sub="Menunggu timbang 2" accent="amber" />
        <StatCard
          label="Berat Bersih Hari Ini"
          value={formatKg(stats.netWeightTodayKg, false)}
          sub={`KG · ${formatTon(stats.netWeightTodayKg)}`}
          accent="navy"
        />
        <StatCard label="Total Supplier" value={String(stats.totalSuppliers)} sub="Aktif" />
        <StatCard label="Total Customer" value={String(stats.totalCustomers)} sub="Aktif" />
      </div>

      {/* Pending Transactions Live Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Transaksi Pending ({pendingTransactions.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sinkronisasi real-time antar komputer · Kendaraan menunggu penimbangan tahap kedua
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('pending')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F2A4A] hover:underline whitespace-nowrap"
          >
            Lihat Semua Pending
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="text-left py-3 px-4 font-semibold">Nomor Tiket</th>
                <th className="text-left py-3 px-4 font-semibold">Plat Nomor</th>
                <th className="text-left py-3 px-4 font-semibold">Sopir</th>
                <th className="text-left py-3 px-4 font-semibold">Supplier / Customer</th>
                <th className="text-left py-3 px-4 font-semibold">Jenis Muatan</th>
                <th className="text-right py-3 px-4 font-semibold">Berat Pertama</th>
                <th className="text-left py-3 px-4 font-semibold">Waktu Timbang 1</th>
                <th className="text-left py-3 px-4 font-semibold">Operator</th>
                <th className="text-left py-3 px-4 font-semibold">Status</th>
                <th className="text-right py-3 px-4 font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pendingTransactions.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-sm text-slate-500">
                    Tidak ada kendaraan pending saat ini.
                  </td>
                </tr>
              ) : (
                pendingTransactions.slice(0, 8).map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0F2A4A] whitespace-nowrap">
                      {tx.ticketNumber}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                      {tx.plateNumber}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{tx.driverName}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{tx.partyName}</div>
                      <div className="text-xs text-slate-500">{tx.category}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{tx.productName}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                      {formatKg(tx.firstWeightKg)}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                      {formatJakartaTime(tx.firstWeighAt)}
                    </td>
                    <td className="py-3 px-4 text-slate-700 text-xs">{tx.operator1Name}</td>
                    <td className="py-3 px-4 text-xs font-semibold text-amber-700 whitespace-nowrap">
                      PENDING
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canAccessPage('second-weigh') && (
                          <button
                            type="button"
                            onClick={() => onSelectSecondWeigh(tx)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md transition-colors"
                          >
                            Timbang 2
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onInspectTransaction(tx)}
                          className="p-1.5 text-slate-500 hover:text-[#0F2A4A] rounded-md"
                          title="Detail Transaksi"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Latest Transactions Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Transaksi Terbaru</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Riwayat penimbangan terakhir di seluruh stasiun timbang
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F2A4A] hover:underline whitespace-nowrap"
          >
            Semua Transaksi
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="text-left py-3 px-4 font-semibold">Nomor Tiket</th>
                <th className="text-left py-3 px-4 font-semibold">Plat Nomor</th>
                <th className="text-left py-3 px-4 font-semibold">Supplier / Customer</th>
                <th className="text-left py-3 px-4 font-semibold">Muatan</th>
                <th className="text-right py-3 px-4 font-semibold">Kosong</th>
                <th className="text-right py-3 px-4 font-semibold">Isi</th>
                <th className="text-right py-3 px-4 font-semibold">Bersih</th>
                <th className="text-left py-3 px-4 font-semibold">Status</th>
                <th className="text-right py-3 px-4 font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-sm text-slate-500">
                    Belum ada transaksi penimbangan tercatat.
                  </td>
                </tr>
              ) : (
                transactions.slice(0, 10).map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0F2A4A] whitespace-nowrap">
                      {tx.ticketNumber}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                      {tx.plateNumber}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{tx.partyName}</div>
                      <div className="text-xs text-slate-500">
                        {tx.category} · {tx.driverName}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{tx.productName}</td>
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
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onInspectTransaction(tx)}
                          className="p-1.5 text-slate-500 hover:text-[#0F2A4A] rounded-md"
                          title="Detail"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintTicket(tx)}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 rounded-md"
                          title="Cetak Tiket"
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
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: 'green' | 'amber' | 'navy';
}) {
  const valColor =
    accent === 'green'
      ? 'text-emerald-700'
      : accent === 'amber'
      ? 'text-amber-700'
      : accent === 'navy'
      ? 'text-[#0F2A4A]'
      : 'text-slate-900';
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="text-xs font-medium text-slate-500 truncate">{label}</div>
      <div className={`mt-2 text-2xl font-bold font-mono-tabular tracking-tight ${valColor}`}>
        {value}
      </div>
      <div className="mt-1 text-[11px] text-slate-400 truncate">{sub}</div>
    </div>
  );
}

export function StatusText({ status }: { status: string }) {
  if (status === 'COMPLETED') {
    return <span className="text-xs font-semibold text-emerald-700">COMPLETED</span>;
  }
  if (status === 'PENDING') {
    return <span className="text-xs font-semibold text-amber-700">PENDING</span>;
  }
  return <span className="text-xs font-semibold text-red-700">CANCELLED</span>;
}
