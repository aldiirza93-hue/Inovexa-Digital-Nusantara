import React, { useEffect, useRef, useState } from 'react';
import { ArchiveRestore, Clock, Database, Download, RotateCcw, ShieldCheck, Upload } from 'lucide-react';
import {
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { ConfirmModal } from '../components/ConfirmModal';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { db, handleFirestoreError, OperationType, tenantCol, tenantDoc } from '../lib/firebase';
import { formatJakartaDateTime, generateDocId } from '../lib/formatters';
import {
  detectLegacyRootData,
  LegacyDetectionSummary,
  runSafeLegacyMigration,
} from '../lib/legacyMigration';
import { BackupLog, LEGACY_TENANT_ID } from '../types/weighbridge';

interface BackupPayload {
  appName: string;
  tenantId?: string;
  companyCode?: string;
  companyName?: string;
  exportedAt: string;
  exportedBy: string;
  version: number;
  data: {
    company_settings: Record<string, unknown>;
    weighing_settings: Record<string, unknown>;
    vehicles: Record<string, unknown>[];
    drivers: Record<string, unknown>[];
    products: Record<string, unknown>[];
    suppliers: Record<string, unknown>[];
    customers: Record<string, unknown>[];
    weighing_transactions: Record<string, unknown>[];
  };
}

function serializeTimestamps(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (obj instanceof Timestamp) {
    return { __ts: obj.toDate().toISOString() };
  }
  if (Array.isArray(obj)) {
    return obj.map(serializeTimestamps);
  }
  if (typeof obj === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      out[k] = serializeTimestamps(v);
    }
    return out;
  }
  return obj;
}

function deserializeTimestamps(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(deserializeTimestamps);
  if (typeof obj === 'object') {
    const rec = obj as Record<string, unknown>;
    if (typeof rec.__ts === 'string' && Object.keys(rec).length === 1) {
      return Timestamp.fromDate(new Date(rec.__ts));
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rec)) {
      out[k] = deserializeTimestamps(v);
    }
    return out;
  }
  return obj;
}

export function BackupRestorePage() {
  const { profile, activeTenantId, activeTenant } = useAuth();
  const {
    companySettings,
    weighingSettings,
    vehicles,
    drivers,
    products,
    suppliers,
    customers,
    transactions,
    logAudit,
  } = useData();

  const [backupLogs, setBackupLogs] = useState<BackupLog[]>([]);
  const [scheduleEnabled, setScheduleEnabled] = useState(true);
  const [scheduleHours, setScheduleHours] = useState(24);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [legacySummary, setLegacySummary] = useState<LegacyDetectionSummary | null>(null);
  const [confirmLegacyOpen, setConfirmLegacyOpen] = useState(false);

  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    payload: BackupPayload;
    totalRecords: number;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!activeTenantId) {
      setBackupLogs([]);
      return;
    }
    const tid = activeTenantId;
    const unsub = onSnapshot(
      query(tenantCol(tid, 'backup_logs'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BackupLog, 'id'>) }));
        setBackupLogs(list);
        const latestSchedule = list.find((l) => typeof l.scheduleEnabled === 'boolean');
        if (latestSchedule) {
          setScheduleEnabled(Boolean(latestSchedule.scheduleEnabled));
          if (latestSchedule.scheduleIntervalHours) {
            setScheduleHours(latestSchedule.scheduleIntervalHours);
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `tenants/${tid}/backup_logs`)
    );
    return unsub;
  }, [activeTenantId]);

  useEffect(() => {
    if (activeTenantId === LEGACY_TENANT_ID) {
      detectLegacyRootData().then(setLegacySummary).catch(() => {});
    } else {
      setLegacySummary(null);
    }
  }, [activeTenantId]);

  const totalLiveRecords =
    vehicles.length +
    drivers.length +
    products.length +
    suppliers.length +
    customers.length +
    transactions.length;

  const handleBackupNow = async () => {
    if (!profile || !activeTenantId || !activeTenant) return;
    setBusy(true);
    setNotice(null);
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const fileName = `WeighTech_${activeTenant.companyCode}_Backup_${stamp}.json`;
      const payload: BackupPayload = {
        appName: 'WeighTech – Digital Weighbridge Solution',
        tenantId: activeTenantId,
        companyCode: activeTenant.companyCode,
        companyName: companySettings.officialName,
        exportedAt: new Date().toISOString(),
        exportedBy: `${profile.fullName} (${profile.email})`,
        version: 2,
        data: {
          company_settings: serializeTimestamps(companySettings) as Record<string, unknown>,
          weighing_settings: serializeTimestamps(weighingSettings) as Record<string, unknown>,
          vehicles: serializeTimestamps(vehicles) as Record<string, unknown>[],
          drivers: serializeTimestamps(drivers) as Record<string, unknown>[],
          products: serializeTimestamps(products) as Record<string, unknown>[],
          suppliers: serializeTimestamps(suppliers) as Record<string, unknown>[],
          customers: serializeTimestamps(customers) as Record<string, unknown>[],
          weighing_transactions: serializeTimestamps(transactions) as Record<string, unknown>[],
        },
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      const logId = generateDocId('bkp');
      await setDoc(tenantDoc(activeTenantId, 'backup_logs', logId), {
        tenantId: activeTenantId,
        type: 'MANUAL_BACKUP',
        fileName,
        totalRecords: totalLiveRecords,
        scheduleEnabled,
        scheduleIntervalHours: scheduleHours,
        performedByUid: profile.uid,
        performedByName: profile.fullName.slice(0, 120),
        notes: `Transaksi: ${transactions.length}, Kendaraan: ${vehicles.length}, Sopir: ${drivers.length}, Supplier: ${suppliers.length}, Customer: ${customers.length}`,
        createdAt: serverTimestamp(),
      });

      await logAudit({
        action: 'BACKUP_DB',
        targetCollection: 'backup_logs',
        targetId: logId,
        afterSummary: `Backup manual perusahaan ${activeTenant.companyCode} diunduh (${fileName}, ${totalLiveRecords} rekaman)`,
      });

      setNotice({ ok: true, text: `Backup berhasil dibuat dan diunduh: ${fileName} (${totalLiveRecords} rekaman).` });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal membuat backup database.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSchedule = async () => {
    if (!profile || !activeTenantId) return;
    setBusy(true);
    setNotice(null);
    try {
      const logId = generateDocId('sch');
      await setDoc(tenantDoc(activeTenantId, 'backup_logs', logId), {
        tenantId: activeTenantId,
        type: 'SCHEDULE_UPDATE',
        fileName: 'SCHEDULE_CONFIG',
        totalRecords: totalLiveRecords,
        scheduleEnabled,
        scheduleIntervalHours: scheduleHours,
        performedByUid: profile.uid,
        performedByName: profile.fullName.slice(0, 120),
        notes: scheduleEnabled
          ? `Jadwal pengingat backup otomatis aktif setiap ${scheduleHours} jam`
          : 'Jadwal backup otomatis dinonaktifkan',
        createdAt: serverTimestamp(),
      });
      await logAudit({
        action: 'UPDATE_SETTINGS',
        targetCollection: 'backup_logs',
        targetId: logId,
        afterSummary: `Jadwal backup otomatis: ${scheduleEnabled ? `Aktif setiap ${scheduleHours} jam` : 'Nonaktif'}`,
      });
      setNotice({ ok: true, text: 'Konfigurasi jadwal backup otomatis berhasil disimpan.' });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Gagal menyimpan jadwal backup.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (!parsed || !parsed.data || !Array.isArray(parsed.data.weighing_transactions)) {
        throw new Error('Format file backup tidak valid. Pastikan menggunakan file JSON backup resmi.');
      }
      if (parsed.tenantId && activeTenantId && parsed.tenantId !== activeTenantId) {
        throw new Error(
          `File backup ini milik perusahaan ${parsed.companyCode || parsed.tenantId}, bukan ${activeTenant?.companyCode || activeTenantId}. Restore lintas perusahaan ditolak demi isolasi data.`
        );
      }
      const total =
        (parsed.data.vehicles?.length || 0) +
        (parsed.data.drivers?.length || 0) +
        (parsed.data.products?.length || 0) +
        (parsed.data.suppliers?.length || 0) +
        (parsed.data.customers?.length || 0) +
        (parsed.data.weighing_transactions?.length || 0);

      setPendingRestore({ fileName: file.name, payload: parsed, totalRecords: total });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'File backup gagal dibaca.' });
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || !profile || !activeTenantId) return;
    setBusy(true);
    setNotice(null);
    try {
      const tid = activeTenantId;
      const { payload, fileName, totalRecords } = pendingRestore;
      const d = payload.data;

      const ops: { col: string; id: string; data: Record<string, unknown> }[] = [];

      const pushList = (colName: string, arr: Record<string, unknown>[] | undefined) => {
        if (!Array.isArray(arr)) return;
        arr.forEach((rawItem) => {
          const item = deserializeTimestamps(rawItem) as Record<string, unknown>;
          const id = String(item.id || item.ticketNumber || generateDocId(colName.slice(0, 3)));
          const cleaned = { ...item };
          delete cleaned.id;
          cleaned.tenantId = tid;
          if (colName === 'weighing_transactions') {
            cleaned.internalId = `${tid}::${cleaned.ticketNumber || id}`;
          }
          cleaned.updatedAt = serverTimestamp();
          if (!cleaned.createdAt) cleaned.createdAt = serverTimestamp();
          if (!cleaned.createdBy && colName !== 'weighing_transactions') {
            cleaned.createdBy = profile.uid;
          }
          ops.push({ col: colName, id, data: cleaned });
        });
      };

      pushList('vehicles', d.vehicles);
      pushList('drivers', d.drivers);
      pushList('products', d.products);
      pushList('suppliers', d.suppliers);
      pushList('customers', d.customers);
      pushList('weighing_transactions', d.weighing_transactions);

      for (let i = 0; i < ops.length; i += 350) {
        const chunk = ops.slice(i, i + 350);
        const batch = writeBatch(db);
        chunk.forEach((op) => {
          batch.set(tenantDoc(tid, op.col, op.id), op.data);
        });
        await batch.commit();
      }

      const logId = generateDocId('rst');
      await setDoc(tenantDoc(tid, 'backup_logs', logId), {
        tenantId: tid,
        type: 'RESTORE',
        fileName: fileName.slice(0, 160),
        totalRecords,
        scheduleEnabled,
        scheduleIntervalHours: scheduleHours,
        performedByUid: profile.uid,
        performedByName: profile.fullName.slice(0, 120),
        notes: `Restore selesai (${ops.length} dokumen dipulihkan ke ruang data ${tid})`,
        createdAt: serverTimestamp(),
      });

      await logAudit({
        action: 'RESTORE_DB',
        targetCollection: 'backup_logs',
        targetId: logId,
        afterSummary: `Restore database dari ${fileName} (${ops.length} dokumen)`,
      });

      setPendingRestore(null);
      setNotice({ ok: true, text: `Restore database berhasil! ${ops.length} dokumen dipulihkan.` });
    } catch (err) {
      setPendingRestore(null);
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Restore database gagal.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRunLegacyMigration = async () => {
    if (!profile) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await runSafeLegacyMigration({
        uid: profile.uid,
        fullName: profile.fullName,
        email: profile.email,
      });
      setConfirmLegacyOpen(false);
      setNotice({
        ok: true,
        text: `Migrasi aman selesai! Backup pra-migrasi "${result.backupFileName}" telah diunduh dan ${result.totalCopied} dokumen historis PT. LESTARI ENERGI ABADI berhasil disalin ke /tenants/${LEGACY_TENANT_ID} tanpa menghapus data lama.`,
      });
      const updated = await detectLegacyRootData();
      setLegacySummary(updated);
    } catch (err) {
      setConfirmLegacyOpen(false);
      setNotice({ ok: false, text: err instanceof Error ? err.message : 'Migrasi data lama gagal.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Backup &amp; Restore Database</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Cadangkan dan pulihkan ruang database terisolasi milik{' '}
          <strong className="text-slate-700">{companySettings.officialName}</strong>{' '}
          <span className="font-mono-tabular">({activeTenant?.companyCode})</span>
        </p>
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

      {/* Safe Non-Destructive Legacy Migration Card (Visible for LEA-0001 when legacy root records exist) */}
      {activeTenantId === LEGACY_TENANT_ID && legacySummary && legacySummary.hasLegacyData && (
        <section className="bg-amber-50/70 border border-amber-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
              <ArchiveRestore className="w-4 h-4 text-amber-700" />
              Migrasi Aman Data Historis PT. LESTARI ENERGI ABADI ({LEGACY_TENANT_ID})
            </div>
            <p className="text-xs text-amber-900 leading-relaxed max-w-2xl">
              Terdeteksi <strong>{legacySummary.counts.transactions} transaksi</strong>,{' '}
              <strong>{legacySummary.counts.vehicles} kendaraan</strong>,{' '}
              <strong>{legacySummary.counts.suppliers} supplier</strong>,{' '}
              <strong>{legacySummary.counts.customers} customer</strong>, dan{' '}
              <strong>{legacySummary.counts.users} user</strong> di koleksi versi sebelumnya. Proses migrasi otomatis mengunduh backup lengkap terlebih dahulu dan menyalin seluruh data ke ruang terisolasi{' '}
              <span className="font-mono-tabular">/tenants/{LEGACY_TENANT_ID}</span>{' '}
              <strong>tanpa menghapus</strong> data lama.
            </p>
            {legacySummary.isAlreadyMigrated && (
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <ShieldCheck className="w-4 h-4" />
                Status: Sudah pernah dimigrasi. Anda dapat menjalankan sinkronisasi ulang kapan saja secara aman.
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmLegacyOpen(true)}
            className="px-4 py-2.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {legacySummary.isAlreadyMigrated ? 'Sinkronisasi Ulang Data Lama' : 'Backup & Migrasi Data Lama Sekarang'}
          </button>
        </section>
      )}

      {/* Database Inventory */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <CountCard label="Transaksi" count={transactions.length} />
        <CountCard label="Kendaraan" count={vehicles.length} />
        <CountCard label="Sopir" count={drivers.length} />
        <CountCard label="Jenis Muatan" count={products.length} />
        <CountCard label="Supplier" count={suppliers.length} />
        <CountCard label="Customer" count={customers.length} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Manual Backup */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Database className="w-4 h-4 text-[#0F2A4A]" />
              Backup Database Perusahaan
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Unduh arsip lengkap berformat JSON khusus perusahaan ini ({totalLiveRecords} rekaman: transaksi, master data, pengaturan perusahaan, dan timbangan).
            </p>
          </div>
          <button
            type="button"
            onClick={handleBackupNow}
            disabled={busy}
            className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            Backup &amp; Download JSON
          </button>
        </div>

        {/* Auto Schedule */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Clock className="w-4 h-4 text-emerald-700" />
              Jadwal Backup Otomatis
            </div>
            <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={scheduleEnabled}
                onChange={(e) => setScheduleEnabled(e.target.checked)}
                className="rounded border-slate-300"
              />
              Aktifkan jadwal backup berkala
            </label>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Interval Jadwal
              </label>
              <select
                value={scheduleHours}
                onChange={(e) => setScheduleHours(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value={12}>Setiap 12 Jam</option>
                <option value={24}>Setiap Hari (24 Jam)</option>
                <option value={168}>Setiap Minggu (7 Hari)</option>
              </select>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSaveSchedule}
            disabled={busy}
            className="w-full py-2.5 px-4 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-50"
          >
            Simpan Jadwal Backup
          </button>
        </div>

        {/* Restore Database */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <RotateCcw className="w-4 h-4 text-amber-700" />
              Restore Database
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Pulihkan data dari file JSON backup resmi milik perusahaan ini. Sistem menolak file backup milik perusahaan lain demi keamanan isolasi tenant.
            </p>
          </div>
          <div>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              onChange={handleRestoreFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              Pilih File Backup (.json)
            </button>
          </div>
        </div>
      </div>

      {/* Backup History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Riwayat Backup, Restore &amp; Migrasi</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="text-left py-3 px-4 font-semibold">Waktu (WIB)</th>
                <th className="text-left py-3 px-4 font-semibold">Tipe</th>
                <th className="text-left py-3 px-4 font-semibold">Nama File</th>
                <th className="text-right py-3 px-4 font-semibold">Total Rekaman</th>
                <th className="text-left py-3 px-4 font-semibold">Pelaksana</th>
                <th className="text-left py-3 px-4 font-semibold">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backupLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    Belum ada riwayat backup database.
                  </td>
                </tr>
              ) : (
                backupLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-tabular text-slate-600 whitespace-nowrap">
                      {formatJakartaDateTime(log.createdAt)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#0F2A4A] whitespace-nowrap">
                      {log.type}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-800">{log.fileName}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                      {log.totalRecords}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{log.performedByName}</td>
                    <td className="py-3 px-4 text-slate-500">{log.notes || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmModal
        open={Boolean(pendingRestore)}
        title="Konfirmasi Restore Database"
        description={`Anda akan memulihkan ${pendingRestore?.totalRecords || 0} rekaman dari file "${pendingRestore?.fileName}" ke ruang database ${activeTenant?.companyCode}.`}
        confirmLabel="Ya, Jalankan Restore"
        variant="danger"
        loading={busy}
        onConfirm={handleConfirmRestore}
        onCancel={() => setPendingRestore(null)}
      />

      <ConfirmModal
        open={confirmLegacyOpen}
        title="Konfirmasi Migrasi Aman Data Lama (LEA-0001)"
        description="Sistem akan mengunduh file backup JSON lengkap terlebih dahulu, lalu menyalin seluruh transaksi, master data, pengaturan, dan user PT. LESTARI ENERGI ABADI ke ruang multi-tenant /tenants/LEA-0001. Tidak ada data lama yang dihapus."
        confirmLabel="Unduh Backup & Jalankan Migrasi"
        variant="primary"
        loading={busy}
        onConfirm={handleRunLegacyMigration}
        onCancel={() => setConfirmLegacyOpen(false)}
      />
    </div>
  );
}

function CountCard({ label, count }: { label: string; count: number }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1.5 text-2xl font-mono-tabular font-bold text-slate-900">{count}</div>
    </div>
  );
}
