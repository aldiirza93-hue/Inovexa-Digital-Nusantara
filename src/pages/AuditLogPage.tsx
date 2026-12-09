import React, { useEffect, useMemo, useState } from 'react';
import { Search, ShieldCheck } from 'lucide-react';
import { limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { handleFirestoreError, OperationType, tenantCol } from '../lib/firebase';
import { formatJakartaDateTime } from '../lib/formatters';
import { AuditLog, ROLE_LABELS } from '../types/weighbridge';

const ACTION_LABELS: Record<string, string> = {
  LOGIN: 'Login',
  LOGOUT: 'Logout',
  REGISTER_COMPANY: 'Registrasi Perusahaan',
  LEGACY_MIGRATION: 'Migrasi Data Lama',
  FIRST_WEIGH: 'Timbang Pertama',
  SECOND_WEIGH: 'Timbang Kedua',
  PRINT_TICKET: 'Cetak Tiket',
  REPRINT_TICKET: 'Cetak Ulang Tiket',
  EDIT_DATA: 'Edit Data Master',
  CANCEL_TRANSACTION: 'Pembatalan Transaksi',
  CORRECT_TRANSACTION: 'Koreksi Transaksi',
  UPDATE_SETTINGS: 'Perubahan Pengaturan',
  USER_MANAGEMENT: 'Manajemen User',
  SUPPORT_GRANT: 'Akses Bantuan Platform',
  BACKUP_DB: 'Backup Database',
  RESTORE_DB: 'Restore Database',
};

export function AuditLogPage() {
  const { activeTenantId } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!activeTenantId) {
      setLogs([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      query(tenantCol(activeTenantId, 'audit_logs'), orderBy('createdAt', 'desc'), limit(250)),
      (snap) => {
        setLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) })));
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, `tenants/${activeTenantId}/audit_logs`);
      }
    );
    return unsub;
  }, [activeTenantId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((item) => {
      if (actionFilter !== 'ALL' && item.action !== actionFilter) return false;
      if (!q) return true;
      return (
        item.actorName.toLowerCase().includes(q) ||
        item.action.toLowerCase().includes(q) ||
        (item.ticketNumber || '').toLowerCase().includes(q) ||
        (item.beforeSummary || '').toLowerCase().includes(q) ||
        (item.afterSummary || '').toLowerCase().includes(q) ||
        (item.reason || '').toLowerCase().includes(q)
      );
    });
  }, [actionFilter, logs, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Audit Log &amp; Keamanan</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Catatan permanen (append-only) seluruh aktivitas login, penimbangan, cetak ulang, koreksi,
            pembatalan, dan perubahan sistem
          </p>
        </div>
        <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-3.5 py-2 rounded-lg">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          Log Audit Tidak Dapat Diubah atau Dihapus
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari pengguna, nomor tiket, detail perubahan, atau alasan..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="ALL">Semua Aktivitas</option>
          {Object.entries(ACTION_LABELS).map(([k, lbl]) => (
            <option key={k} value={k}>
              {lbl}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="text-left py-3 px-4 font-semibold">Waktu (WIB)</th>
                <th className="text-left py-3 px-4 font-semibold">Pengguna &amp; Role</th>
                <th className="text-left py-3 px-4 font-semibold">Aktivitas</th>
                <th className="text-left py-3 px-4 font-semibold">No. Tiket</th>
                <th className="text-left py-3 px-4 font-semibold">Sebelum Perubahan</th>
                <th className="text-left py-3 px-4 font-semibold">Sesudah Perubahan</th>
                <th className="text-left py-3 px-4 font-semibold">Alasan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    Memuat catatan audit...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    Tidak ada catatan audit sesuai filter.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                      {formatJakartaDateTime(item.createdAt)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{item.actorName}</div>
                      <div className="text-[11px] text-slate-500">{ROLE_LABELS[item.actorRole]}</div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#0F2A4A] whitespace-nowrap">
                      {ACTION_LABELS[item.action] || item.action}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-800 whitespace-nowrap">
                      {item.ticketNumber || '-'}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs break-words">
                      {item.beforeSummary || '-'}
                    </td>
                    <td className="py-3 px-4 text-slate-800 max-w-xs break-words">
                      {item.afterSummary || '-'}
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-xs break-words">
                      {item.reason || '-'}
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
