import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, tenantCol, tenantDoc } from '../lib/firebase';
import {
  generateDocId,
  getJakartaCompactDateKey,
  getJakartaDateKey,
  sanitizePlate,
} from '../lib/formatters';
import {
  CompanySettings,
  CompanySnapshot,
  DEFAULT_COMPANY_SETTINGS,
  DEFAULT_WEIGHING_SETTINGS,
  Driver,
  Party,
  Product,
  TransactionCategory,
  Vehicle,
  WeighingOrder,
  WeighingSettings,
  WeighingTransaction,
  WeightSource,
} from '../types/weighbridge';
import { useAuth } from './AuthContext';

export interface FirstWeighInput {
  category: TransactionCategory;
  partyId: string;
  partyCode: string;
  partyName: string;
  vehicleId: string;
  plateNumber: string;
  vehicleType: string;
  driverId: string;
  driverName: string;
  driverPhone: string;
  productId: string;
  productName: string;
  origin: string;
  destination: string;
  weighingOrder: WeighingOrder;
  firstWeightKg: number;
  firstWeightSource: WeightSource;
  firstWeightRaw: string;
  notes: string;
}

export interface SecondWeighInput {
  ticketNumber: string;
  secondWeightKg: number;
  secondWeightSource: WeightSource;
  secondWeightRaw: string;
  notes?: string;
}

interface DataContextValue {
  companySettings: CompanySettings;
  weighingSettings: WeighingSettings;
  pendingTransactions: WeighingTransaction[];
  transactions: WeighingTransaction[];
  vehicles: Vehicle[];
  drivers: Driver[];
  products: Product[];
  suppliers: Party[];
  customers: Party[];
  loadingData: boolean;
  createFirstWeigh: (input: FirstWeighInput) => Promise<WeighingTransaction>;
  completeSecondWeigh: (input: SecondWeighInput) => Promise<WeighingTransaction>;
  recordTicketPrint: (ticketNumber: string, isReprint: boolean) => Promise<void>;
  cancelTransaction: (ticketNumber: string, reason: string) => Promise<void>;
  correctTransaction: (
    ticketNumber: string,
    updates: Partial<WeighingTransaction>,
    reason: string
  ) => Promise<void>;
  saveCompanySettings: (settings: CompanySettings) => Promise<void>;
  saveWeighingSettings: (settings: WeighingSettings) => Promise<void>;
  logAudit: (params: {
    action: string;
    ticketNumber?: string;
    targetCollection?: string;
    targetId?: string;
    beforeSummary?: string;
    afterSummary?: string;
    reason?: string;
  }) => Promise<void>;
  seedInitialMasterData: () => Promise<number>;
}

const DataContext = createContext<DataContextValue | null>(null);

function buildCompanySnapshot(
  cs: CompanySettings,
  tenantId: string,
  companyCode: string
): CompanySnapshot {
  return {
    tenantId,
    companyCode,
    officialName: cs.officialName.slice(0, 160),
    shortName: (cs.shortName || '').slice(0, 60),
    logoUrl: (cs.logoUrl || '').slice(0, 160000),
    address: (cs.address || '').slice(0, 300),
    city: (cs.city || '').slice(0, 100),
    province: (cs.province || '').slice(0, 100),
    phone: (cs.phone || '').slice(0, 40),
    email: (cs.email || '').slice(0, 160),
    siteName: (cs.siteName || '').slice(0, 160),
    siteAddress: (cs.siteAddress || '').slice(0, 300),
    picName: (cs.picName || '').slice(0, 120),
    picTitle: (cs.picTitle || '').slice(0, 120),
  };
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { authReady, profile, activeTenantId, activeTenant, activeMember } = useAuth();
  const isTenantOperational = Boolean(
    authReady &&
      profile &&
      activeTenantId &&
      activeTenant &&
      activeTenant.status !== 'SUSPENDED' &&
      activeMember &&
      activeMember.status === 'ACTIVE'
  );

  const [companySettings, setCompanySettings] = useState<CompanySettings>(DEFAULT_COMPANY_SETTINGS);
  const [weighingSettings, setWeighingSettings] = useState<WeighingSettings>(DEFAULT_WEIGHING_SETTINGS);
  const [pendingTransactions, setPendingTransactions] = useState<WeighingTransaction[]>([]);
  const [transactions, setTransactions] = useState<WeighingTransaction[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Party[]>([]);
  const [customers, setCustomers] = useState<Party[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const logAudit = useCallback(
    async (params: {
      action: string;
      ticketNumber?: string;
      targetCollection?: string;
      targetId?: string;
      beforeSummary?: string;
      afterSummary?: string;
      reason?: string;
    }) => {
      if (!profile || !activeTenantId) return;
      const logId = generateDocId('log');
      try {
        await setDoc(tenantDoc(activeTenantId, 'audit_logs', logId), {
          tenantId: activeTenantId,
          actorUid: profile.uid,
          actorName: profile.fullName.slice(0, 120),
          actorRole: profile.role,
          action: params.action.slice(0, 60),
          ticketNumber: (params.ticketNumber || '').slice(0, 24),
          targetCollection: (params.targetCollection || '').slice(0, 60),
          targetId: (params.targetId || '').slice(0, 128),
          beforeSummary: (params.beforeSummary || '').slice(0, 2000),
          afterSummary: (params.afterSummary || '').slice(0, 2000),
          reason: (params.reason || '').slice(0, 400),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Failed to write tenant audit log:', err);
      }
    },
    [activeTenantId, profile]
  );

  // Strict tenant-isolated real-time Firestore listeners
  useEffect(() => {
    if (!isTenantOperational || !activeTenantId) {
      setCompanySettings(DEFAULT_COMPANY_SETTINGS);
      setWeighingSettings(DEFAULT_WEIGHING_SETTINGS);
      setPendingTransactions([]);
      setTransactions([]);
      setVehicles([]);
      setDrivers([]);
      setProducts([]);
      setSuppliers([]);
      setCustomers([]);
      setLoadingData(false);
      return;
    }

    // Clear previous company state immediately upon tenant switch
    setPendingTransactions([]);
    setTransactions([]);
    setVehicles([]);
    setDrivers([]);
    setProducts([]);
    setSuppliers([]);
    setCustomers([]);
    setLoadingData(true);

    const tid = activeTenantId;
    const unsubs: (() => void)[] = [];

    // 1. Company Settings
    unsubs.push(
      onSnapshot(
        tenantDoc(tid, 'company_settings', 'main'),
        (snap) => {
          if (snap.exists()) {
            setCompanySettings({
              ...DEFAULT_COMPANY_SETTINGS,
              ...(snap.data() as CompanySettings),
              tenantId: tid,
            });
          } else if (activeTenant) {
            setCompanySettings({
              ...DEFAULT_COMPANY_SETTINGS,
              tenantId: tid,
              officialName: activeTenant.officialName,
              shortName: activeTenant.shortName,
              logoUrl: activeTenant.logoUrl || DEFAULT_COMPANY_SETTINGS.logoUrl,
              address: activeTenant.address || '',
              city: activeTenant.city || '',
              province: activeTenant.province || '',
              postalCode: activeTenant.postalCode || '',
              phone: activeTenant.phone || '',
              email: activeTenant.email || '',
              website: activeTenant.website || '',
              npwp: activeTenant.npwp || '',
              businessField: activeTenant.businessField || '',
            });
          }
        },
        (error) => handleFirestoreError(error, OperationType.GET, `tenants/${tid}/company_settings/main`)
      )
    );

    // 2. Weighing Settings
    unsubs.push(
      onSnapshot(
        tenantDoc(tid, 'weighing_settings', 'scale_main'),
        (snap) => {
          if (snap.exists()) {
            setWeighingSettings({
              ...DEFAULT_WEIGHING_SETTINGS,
              ...(snap.data() as WeighingSettings),
              tenantId: tid,
            });
          } else {
            setWeighingSettings({ ...DEFAULT_WEIGHING_SETTINGS, tenantId: tid });
          }
        },
        (error) => handleFirestoreError(error, OperationType.GET, `tenants/${tid}/weighing_settings/scale_main`)
      )
    );

    // 3. Pending Transactions (tenant-scoped)
    unsubs.push(
      onSnapshot(
        query(tenantCol(tid, 'weighing_transactions'), where('status', '==', 'PENDING'), limit(150)),
        (snap) => {
          const items = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<WeighingTransaction, 'id'>) }))
            .sort((a, b) => {
              const ta =
                a.createdAt && typeof a.createdAt === 'object' && 'toMillis' in a.createdAt
                  ? a.createdAt.toMillis()
                  : 0;
              const tb =
                b.createdAt && typeof b.createdAt === 'object' && 'toMillis' in b.createdAt
                  ? b.createdAt.toMillis()
                  : 0;
              return tb - ta;
            });
          setPendingTransactions(items);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `tenants/${tid}/weighing_transactions`)
      )
    );

    // 4. All Recent Transactions (tenant-scoped)
    unsubs.push(
      onSnapshot(
        query(tenantCol(tid, 'weighing_transactions'), orderBy('createdAt', 'desc'), limit(300)),
        (snap) => {
          setTransactions(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WeighingTransaction, 'id'>) }))
          );
          setLoadingData(false);
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `tenants/${tid}/weighing_transactions`)
      )
    );

    // 5. Master Data: Vehicles
    unsubs.push(
      onSnapshot(
        query(tenantCol(tid, 'vehicles'), orderBy('plateNumber', 'asc'), limit(300)),
        (snap) => {
          setVehicles(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Vehicle, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `tenants/${tid}/vehicles`)
      )
    );

    // 6. Master Data: Drivers
    unsubs.push(
      onSnapshot(
        query(tenantCol(tid, 'drivers'), orderBy('name', 'asc'), limit(300)),
        (snap) => {
          setDrivers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Driver, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `tenants/${tid}/drivers`)
      )
    );

    // 7. Master Data: Products
    unsubs.push(
      onSnapshot(
        query(tenantCol(tid, 'products'), orderBy('name', 'asc'), limit(200)),
        (snap) => {
          setProducts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `tenants/${tid}/products`)
      )
    );

    // 8. Master Data: Suppliers
    unsubs.push(
      onSnapshot(
        query(tenantCol(tid, 'suppliers'), orderBy('name', 'asc'), limit(200)),
        (snap) => {
          setSuppliers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Party, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `tenants/${tid}/suppliers`)
      )
    );

    // 9. Master Data: Customers
    unsubs.push(
      onSnapshot(
        query(tenantCol(tid, 'customers'), orderBy('name', 'asc'), limit(200)),
        (snap) => {
          setCustomers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Party, 'id'>) })));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `tenants/${tid}/customers`)
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [activeTenant, activeTenantId, isTenantOperational]);

  /** Atomic First Weighing with independent per-company daily sequence WB-YYYYMMDD-0001 */
  const createFirstWeigh = useCallback(
    async (input: FirstWeighInput): Promise<WeighingTransaction> => {
      if (!profile || !activeTenantId || !activeTenant) {
        throw new Error('Sesi perusahaan aktif tidak valid.');
      }
      const weightInt = Math.round(input.firstWeightKg);
      if (!Number.isInteger(weightInt) || weightInt <= 0) {
        throw new Error('Berat timbang pertama harus berupa angka positif yang valid.');
      }

      const tid = activeTenantId;
      const now = new Date();
      const compactDate = getJakartaCompactDateKey(now);
      const isoDate = getJakartaDateKey(now);
      const seqRef = tenantDoc(tid, 'ticket_sequences', compactDate);
      const snapshot = buildCompanySnapshot(companySettings, tid, activeTenant.companyCode);
      const cleanPlate = sanitizePlate(input.plateNumber);

      let generatedTicket = '';
      try {
        await runTransaction(db, async (tx) => {
          const seqSnap = await tx.get(seqRef);
          const nextNum = seqSnap.exists() ? Number(seqSnap.data().lastNumber || 0) + 1 : 1;
          generatedTicket = `WB-${compactDate}-${String(nextNum).padStart(4, '0')}`;

          const txRef = tenantDoc(tid, 'weighing_transactions', generatedTicket);
          const existingTx = await tx.get(txRef);
          if (existingTx.exists()) {
            throw new Error(`Nomor tiket ${generatedTicket} sudah terdaftar. Silakan ulangi.`);
          }

          if (seqSnap.exists()) {
            tx.update(seqRef, {
              tenantId: tid,
              dateKey: compactDate,
              lastNumber: nextNum,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(seqRef, {
              tenantId: tid,
              dateKey: compactDate,
              lastNumber: 1,
              updatedAt: serverTimestamp(),
            });
          }

          const newTxData = {
            tenantId: tid,
            internalId: `${tid}::${generatedTicket}`,
            ticketNumber: generatedTicket,
            dateKey: isoDate,
            category: input.category,
            partyId: (input.partyId || '').slice(0, 128),
            partyCode: (input.partyCode || '').slice(0, 40),
            partyName: input.partyName.trim().slice(0, 160),
            vehicleId: (input.vehicleId || '').slice(0, 128),
            plateNumber: cleanPlate.slice(0, 24),
            vehicleType: input.vehicleType.trim().slice(0, 40),
            driverId: (input.driverId || '').slice(0, 128),
            driverName: input.driverName.trim().slice(0, 120),
            driverPhone: (input.driverPhone || '').trim().slice(0, 30),
            productId: (input.productId || '').slice(0, 128),
            productName: input.productName.trim().slice(0, 120),
            origin: (input.origin || '').trim().slice(0, 160),
            destination: (input.destination || '').trim().slice(0, 160),
            weighingOrder: input.weighingOrder,
            firstWeightKg: weightInt,
            secondWeightKg: null,
            tareWeightKg: input.weighingOrder === 'TARE_FIRST' ? weightInt : null,
            grossWeightKg: input.weighingOrder === 'GROSS_FIRST' ? weightInt : null,
            netWeightKg: null,
            firstWeighAt: serverTimestamp(),
            secondWeighAt: null,
            operator1Uid: profile.uid,
            operator1Name: profile.fullName.slice(0, 120),
            operator2Uid: null,
            operator2Name: null,
            firstWeightSource: input.firstWeightSource,
            firstWeightRaw: (input.firstWeightRaw || `MANUAL_LOCK_${weightInt}`).slice(0, 200),
            secondWeightSource: null,
            secondWeightRaw: null,
            status: 'PENDING',
            printCount: 0,
            notes: (input.notes || '').trim().slice(0, 500),
            cancelReason: null,
            cancelledByUid: null,
            cancelledByName: null,
            cancelledAt: null,
            correctionReason: null,
            correctedByUid: null,
            correctedByName: null,
            correctedAt: null,
            companySnapshot: snapshot,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          tx.set(txRef, newTxData);
        });

        try {
          const readingId = generateDocId('rd');
          await setDoc(tenantDoc(tid, 'weighing_readings', readingId), {
            tenantId: tid,
            ticketNumber: generatedTicket,
            stage: 'FIRST',
            rawFrame: (input.firstWeightRaw || `ST,GS,+${weightInt} kg`).slice(0, 200),
            parsedWeightKg: weightInt,
            isStable: true,
            source: input.firstWeightSource,
            operatorUid: profile.uid,
            recordedAt: serverTimestamp(),
          });
        } catch (readErr) {
          console.warn('Weighing reading log skipped:', readErr);
        }

        await logAudit({
          action: 'FIRST_WEIGH',
          ticketNumber: generatedTicket,
          targetCollection: 'weighing_transactions',
          targetId: generatedTicket,
          afterSummary: `Plat ${cleanPlate}, ${input.partyName}, ${input.productName}, Berat 1: ${weightInt} KG (${input.weighingOrder})`,
        });

        return {
          id: generatedTicket,
          tenantId: tid,
          internalId: `${tid}::${generatedTicket}`,
          ticketNumber: generatedTicket,
          dateKey: isoDate,
          category: input.category,
          partyId: input.partyId,
          partyCode: input.partyCode,
          partyName: input.partyName.trim(),
          vehicleId: input.vehicleId,
          plateNumber: cleanPlate,
          vehicleType: input.vehicleType,
          driverId: input.driverId,
          driverName: input.driverName.trim(),
          driverPhone: input.driverPhone.trim(),
          productId: input.productId,
          productName: input.productName.trim(),
          origin: input.origin.trim(),
          destination: input.destination.trim(),
          weighingOrder: input.weighingOrder,
          firstWeightKg: weightInt,
          secondWeightKg: null,
          tareWeightKg: input.weighingOrder === 'TARE_FIRST' ? weightInt : null,
          grossWeightKg: input.weighingOrder === 'GROSS_FIRST' ? weightInt : null,
          netWeightKg: null,
          firstWeighAt: null,
          secondWeighAt: null,
          operator1Uid: profile.uid,
          operator1Name: profile.fullName,
          operator2Uid: null,
          operator2Name: null,
          firstWeightSource: input.firstWeightSource,
          firstWeightRaw: input.firstWeightRaw,
          secondWeightSource: null,
          secondWeightRaw: null,
          status: 'PENDING',
          printCount: 0,
          notes: input.notes.trim(),
          companySnapshot: snapshot,
          createdAt: null,
          updatedAt: null,
        };
      } catch (error) {
        if (error instanceof Error && error.message.includes('Nomor tiket')) {
          throw error;
        }
        handleFirestoreError(
          error,
          OperationType.CREATE,
          `tenants/${tid}/weighing_transactions/${generatedTicket || 'new'}`
        );
      }
    },
    [activeTenant, activeTenantId, companySettings, logAudit, profile]
  );

  /** Atomic Second Weighing strictly scoped to active tenant */
  const completeSecondWeigh = useCallback(
    async (input: SecondWeighInput): Promise<WeighingTransaction> => {
      if (!profile || !activeTenantId) throw new Error('Sesi perusahaan aktif tidak valid.');
      const secondWeightInt = Math.round(input.secondWeightKg);
      if (!Number.isInteger(secondWeightInt) || secondWeightInt <= 0) {
        throw new Error('Berat timbang kedua harus berupa angka positif yang valid.');
      }

      const tid = activeTenantId;
      const txRef = tenantDoc(tid, 'weighing_transactions', input.ticketNumber);
      let completedTx: WeighingTransaction | null = null;

      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(txRef);
          if (!snap.exists()) {
            throw new Error(`Transaksi ${input.ticketNumber} tidak ditemukan.`);
          }
          const existing = snap.data() as WeighingTransaction;
          if (existing.status !== 'PENDING') {
            throw new Error(
              `Transaksi ${input.ticketNumber} sudah berstatus ${existing.status} dan tidak dapat ditimbang ulang.`
            );
          }

          const firstKg = Math.round(existing.firstWeightKg);
          let tareWeightKg: number;
          let grossWeightKg: number;

          if (existing.weighingOrder === 'TARE_FIRST') {
            tareWeightKg = firstKg;
            grossWeightKg = secondWeightInt;
          } else {
            grossWeightKg = firstKg;
            tareWeightKg = secondWeightInt;
          }

          if (grossWeightKg < tareWeightKg) {
            throw new Error(
              `Berat isi (${grossWeightKg.toLocaleString('id-ID')} KG) tidak boleh lebih kecil dari berat kosong (${tareWeightKg.toLocaleString('id-ID')} KG). Periksa urutan timbang atau muatan truk.`
            );
          }

          const netWeightKg = grossWeightKg - tareWeightKg;
          const updatedNotes = (input.notes !== undefined ? input.notes : existing.notes || '')
            .trim()
            .slice(0, 500);

          tx.update(txRef, {
            tenantId: tid,
            secondWeightKg: secondWeightInt,
            tareWeightKg,
            grossWeightKg,
            netWeightKg,
            secondWeighAt: serverTimestamp(),
            operator2Uid: profile.uid,
            operator2Name: profile.fullName.slice(0, 120),
            secondWeightSource: input.secondWeightSource,
            secondWeightRaw: (input.secondWeightRaw || `ST,GS,+${secondWeightInt} kg`).slice(0, 200),
            status: 'COMPLETED',
            notes: updatedNotes,
            updatedAt: serverTimestamp(),
          });

          completedTx = {
            ...existing,
            id: input.ticketNumber,
            tenantId: tid,
            secondWeightKg: secondWeightInt,
            tareWeightKg,
            grossWeightKg,
            netWeightKg,
            operator2Uid: profile.uid,
            operator2Name: profile.fullName,
            secondWeightSource: input.secondWeightSource,
            secondWeightRaw: input.secondWeightRaw,
            status: 'COMPLETED',
            notes: updatedNotes,
          };
        });

        try {
          const readingId = generateDocId('rd');
          await setDoc(tenantDoc(tid, 'weighing_readings', readingId), {
            tenantId: tid,
            ticketNumber: input.ticketNumber,
            stage: 'SECOND',
            rawFrame: (input.secondWeightRaw || `ST,GS,+${secondWeightInt} kg`).slice(0, 200),
            parsedWeightKg: secondWeightInt,
            isStable: true,
            source: input.secondWeightSource,
            operatorUid: profile.uid,
            recordedAt: serverTimestamp(),
          });
        } catch (readErr) {
          console.warn('Weighing reading log skipped:', readErr);
        }

        const result = completedTx as unknown as WeighingTransaction;
        await logAudit({
          action: 'SECOND_WEIGH',
          ticketNumber: input.ticketNumber,
          targetCollection: 'weighing_transactions',
          targetId: input.ticketNumber,
          beforeSummary: `Status: PENDING, Berat 1: ${result.firstWeightKg} KG`,
          afterSummary: `Status: COMPLETED, Kosong: ${result.tareWeightKg} KG, Isi: ${result.grossWeightKg} KG, Bersih: ${result.netWeightKg} KG`,
        });

        return result;
      } catch (error) {
        if (
          error instanceof Error &&
          (error.message.includes('sudah berstatus') ||
            error.message.includes('tidak boleh lebih kecil') ||
            error.message.includes('tidak ditemukan'))
        ) {
          throw error;
        }
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `tenants/${tid}/weighing_transactions/${input.ticketNumber}`
        );
      }
    },
    [activeTenantId, logAudit, profile]
  );

  const recordTicketPrint = useCallback(
    async (ticketNumber: string, isReprint: boolean) => {
      if (!activeTenantId) return;
      const tid = activeTenantId;
      const txRef = tenantDoc(tid, 'weighing_transactions', ticketNumber);
      try {
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(txRef);
          if (!snap.exists()) return;
          const currentCount = Number(snap.data().printCount || 0);
          tx.update(txRef, {
            tenantId: tid,
            printCount: currentCount + 1,
            updatedAt: serverTimestamp(),
          });
        });
        await logAudit({
          action: isReprint ? 'REPRINT_TICKET' : 'PRINT_TICKET',
          ticketNumber,
          targetCollection: 'weighing_transactions',
          targetId: ticketNumber,
          afterSummary: isReprint ? 'Cetak ulang tiket timbangan' : 'Cetak tiket timbangan pertama kali',
        });
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `tenants/${tid}/weighing_transactions/${ticketNumber}`
        );
      }
    },
    [activeTenantId, logAudit]
  );

  const cancelTransaction = useCallback(
    async (ticketNumber: string, reason: string) => {
      if (!profile || !activeTenantId) throw new Error('Sesi perusahaan tidak valid.');
      const cleanReason = reason.trim();
      if (cleanReason.length < 3) throw new Error('Alasan pembatalan wajib diisi minimal 3 karakter.');
      const tid = activeTenantId;
      const txRef = tenantDoc(tid, 'weighing_transactions', ticketNumber);
      try {
        const existing = transactions.find((t) => t.ticketNumber === ticketNumber);
        await updateDoc(txRef, {
          tenantId: tid,
          status: 'CANCELLED',
          cancelReason: cleanReason.slice(0, 400),
          cancelledByUid: profile.uid,
          cancelledByName: profile.fullName.slice(0, 120),
          cancelledAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAudit({
          action: 'CANCEL_TRANSACTION',
          ticketNumber,
          targetCollection: 'weighing_transactions',
          targetId: ticketNumber,
          beforeSummary: existing ? `Status: ${existing.status}, Plat: ${existing.plateNumber}` : '',
          afterSummary: `Status: CANCELLED`,
          reason: cleanReason,
        });
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `tenants/${tid}/weighing_transactions/${ticketNumber}`
        );
      }
    },
    [activeTenantId, logAudit, profile, transactions]
  );

  const correctTransaction = useCallback(
    async (ticketNumber: string, updates: Partial<WeighingTransaction>, reason: string) => {
      if (!profile || !activeTenantId) throw new Error('Sesi perusahaan tidak valid.');
      const cleanReason = reason.trim();
      if (cleanReason.length < 3) throw new Error('Alasan koreksi wajib diisi minimal 3 karakter.');
      const existing = transactions.find((t) => t.ticketNumber === ticketNumber);
      if (!existing) throw new Error('Transaksi tidak ditemukan.');

      const tid = activeTenantId;
      const firstKg = Math.round(updates.firstWeightKg ?? existing.firstWeightKg);
      const secondKg =
        existing.status === 'COMPLETED'
          ? Math.round(updates.secondWeightKg ?? existing.secondWeightKg ?? 0)
          : null;
      const order = updates.weighingOrder ?? existing.weighingOrder;

      let tareWeightKg = existing.tareWeightKg ?? null;
      let grossWeightKg = existing.grossWeightKg ?? null;
      let netWeightKg = existing.netWeightKg ?? null;

      if (existing.status === 'COMPLETED' && secondKg !== null) {
        if (order === 'TARE_FIRST') {
          tareWeightKg = firstKg;
          grossWeightKg = secondKg;
        } else {
          grossWeightKg = firstKg;
          tareWeightKg = secondKg;
        }
        if (grossWeightKg < tareWeightKg) {
          throw new Error('Berat isi tidak boleh lebih kecil dari berat kosong.');
        }
        netWeightKg = grossWeightKg - tareWeightKg;
      } else {
        tareWeightKg = order === 'TARE_FIRST' ? firstKg : null;
        grossWeightKg = order === 'GROSS_FIRST' ? firstKg : null;
        netWeightKg = null;
      }

      const payload: Record<string, unknown> = {
        tenantId: tid,
        category: updates.category ?? existing.category,
        partyId: updates.partyId ?? existing.partyId ?? '',
        partyCode: updates.partyCode ?? existing.partyCode ?? '',
        partyName: (updates.partyName ?? existing.partyName).trim().slice(0, 160),
        plateNumber: sanitizePlate(updates.plateNumber ?? existing.plateNumber).slice(0, 24),
        vehicleType: (updates.vehicleType ?? existing.vehicleType).trim().slice(0, 40),
        driverName: (updates.driverName ?? existing.driverName).trim().slice(0, 120),
        driverPhone: (updates.driverPhone ?? existing.driverPhone ?? '').trim().slice(0, 30),
        productName: (updates.productName ?? existing.productName).trim().slice(0, 120),
        origin: (updates.origin ?? existing.origin ?? '').trim().slice(0, 160),
        destination: (updates.destination ?? existing.destination ?? '').trim().slice(0, 160),
        weighingOrder: order,
        firstWeightKg: firstKg,
        secondWeightKg: secondKg,
        tareWeightKg,
        grossWeightKg,
        netWeightKg,
        notes: (updates.notes ?? existing.notes ?? '').trim().slice(0, 500),
        correctionReason: cleanReason.slice(0, 400),
        correctedByUid: profile.uid,
        correctedByName: profile.fullName.slice(0, 120),
        correctedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await updateDoc(tenantDoc(tid, 'weighing_transactions', ticketNumber), payload);
        await logAudit({
          action: 'CORRECT_TRANSACTION',
          ticketNumber,
          targetCollection: 'weighing_transactions',
          targetId: ticketNumber,
          beforeSummary: `Plat: ${existing.plateNumber}, Pihak: ${existing.partyName}, Muatan: ${existing.productName}, B1: ${existing.firstWeightKg} KG, B2: ${existing.secondWeightKg ?? '-'} KG, Net: ${existing.netWeightKg ?? '-'} KG`,
          afterSummary: `Plat: ${payload.plateNumber}, Pihak: ${payload.partyName}, Muatan: ${payload.productName}, B1: ${firstKg} KG, B2: ${secondKg ?? '-'} KG, Net: ${netWeightKg ?? '-'} KG`,
          reason: cleanReason,
        });
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `tenants/${tid}/weighing_transactions/${ticketNumber}`
        );
      }
    },
    [activeTenantId, logAudit, profile, transactions]
  );

  const saveCompanySettings = useCallback(
    async (settings: CompanySettings) => {
      if (!profile || !activeTenantId) return;
      const tid = activeTenantId;
      const cleanOfficialName = settings.officialName.trim().slice(0, 160);
      const cleanShortName = settings.shortName.trim().slice(0, 60);
      const cleanLogo = (settings.logoUrl || '').slice(0, 160000);
      try {
        await setDoc(tenantDoc(tid, 'company_settings', 'main'), {
          tenantId: tid,
          officialName: cleanOfficialName,
          shortName: cleanShortName,
          logoUrl: cleanLogo,
          address: settings.address.trim().slice(0, 300),
          city: (settings.city || '').trim().slice(0, 100),
          province: (settings.province || '').trim().slice(0, 100),
          postalCode: (settings.postalCode || '').trim().slice(0, 20),
          phone: settings.phone.trim().slice(0, 40),
          whatsapp: (settings.whatsapp || '').trim().slice(0, 40),
          email: (settings.email || '').trim().slice(0, 160),
          website: (settings.website || '').trim().slice(0, 160),
          npwp: (settings.npwp || '').trim().slice(0, 40),
          businessField: (settings.businessField || '').trim().slice(0, 160),
          siteName: settings.siteName.trim().slice(0, 160),
          siteAddress: (settings.siteAddress || '').trim().slice(0, 300),
          picName: settings.picName.trim().slice(0, 120),
          picTitle: (settings.picTitle || '').trim().slice(0, 120),
          updatedAt: serverTimestamp(),
          updatedBy: profile.uid,
        });

        // Also sync display metadata onto tenant root & owner's membership card if SUPER_ADMIN
        if (profile.role === 'SUPER_ADMIN') {
          await updateDoc(doc(db, 'tenants', tid), {
            officialName: cleanOfficialName,
            shortName: cleanShortName,
            logoUrl: cleanLogo,
            address: settings.address.trim().slice(0, 300),
            city: (settings.city || '').trim().slice(0, 100),
            province: (settings.province || '').trim().slice(0, 100),
            postalCode: (settings.postalCode || '').trim().slice(0, 20),
            phone: settings.phone.trim().slice(0, 40),
            website: (settings.website || '').trim().slice(0, 160),
            npwp: (settings.npwp || '').trim().slice(0, 40),
            businessField: (settings.businessField || '').trim().slice(0, 160),
            updatedAt: serverTimestamp(),
          }).catch(() => {});

          await updateDoc(doc(db, 'users', profile.uid, 'memberships', tid), {
            companyName: cleanOfficialName,
            shortName: cleanShortName,
            logoUrl: cleanLogo,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }

        await logAudit({
          action: 'UPDATE_SETTINGS',
          targetCollection: 'company_settings',
          targetId: 'main',
          afterSummary: `Memperbarui profil perusahaan: ${cleanOfficialName} (${settings.siteName})`,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `tenants/${tid}/company_settings/main`);
      }
    },
    [activeTenantId, logAudit, profile]
  );

  const saveWeighingSettings = useCallback(
    async (settings: WeighingSettings) => {
      if (!profile || !activeTenantId) return;
      const tid = activeTenantId;
      try {
        await setDoc(tenantDoc(tid, 'weighing_settings', 'scale_main'), {
          tenantId: tid,
          portName: settings.portName.trim().slice(0, 24),
          baudRate: settings.baudRate,
          dataBits: settings.dataBits,
          parity: settings.parity,
          stopBits: settings.stopBits,
          flowControl: settings.flowControl,
          connectionMode: settings.connectionMode,
          bridgeUrl: (settings.bridgeUrl || 'ws://127.0.0.1:8765').trim().slice(0, 200),
          parserPreset: settings.parserPreset,
          parserRegex: (settings.parserRegex || '').slice(0, 200),
          stableToken: (settings.stableToken || 'ST').slice(0, 30),
          unstableToken: (settings.unstableToken || 'US').slice(0, 30),
          minValidWeightKg: Math.round(settings.minValidWeightKg || 100),
          maxValidWeightKg: Math.round(settings.maxValidWeightKg || 120000),
          defaultPaperSize: settings.defaultPaperSize || 'A5',
          updatedAt: serverTimestamp(),
          updatedBy: profile.uid,
        });
        await logAudit({
          action: 'UPDATE_SETTINGS',
          targetCollection: 'weighing_settings',
          targetId: 'scale_main',
          afterSummary: `Mode: ${settings.connectionMode}, Port: ${settings.portName}, Baud: ${settings.baudRate}, Parser: ${settings.parserPreset}`,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `tenants/${tid}/weighing_settings/scale_main`);
      }
    },
    [activeTenantId, logAudit, profile]
  );

  /** Explicit user-triggered seed of standard Indonesian industrial master data scoped to active tenant */
  const seedInitialMasterData = useCallback(async (): Promise<number> => {
    if (!profile || !activeTenantId) return 0;
    const tid = activeTenantId;
    let added = 0;
    const batch = writeBatch(db);
    const nowTs = serverTimestamp();

    const existingProds = await getDocs(query(tenantCol(tid, 'products'), limit(1)));
    if (existingProds.empty) {
      const sampleProducts = [
        { code: 'PRD-001', name: 'Kelapa Sawit (TBS)', category: 'Perkebunan', notes: 'Tandan Buah Segar' },
        { code: 'PRD-002', name: 'CPO (Crude Palm Oil)', category: 'Olahan', notes: 'Minyak sawit mentah' },
        { code: 'PRD-003', name: 'Palm Kernel', category: 'Olahan', notes: 'Inti sawit' },
        { code: 'PRD-004', name: 'Batu Bara', category: 'Energi', notes: 'Batubara kalori menengah' },
        { code: 'PRD-005', name: 'Cangkang Sawit', category: 'Biomassa', notes: 'Bahan bakar boiler' },
        { code: 'PRD-006', name: 'Pasir & Batu Split', category: 'Material', notes: 'Material konstruksi' },
        { code: 'PRD-007', name: 'Pupuk NPK', category: 'Agrikultur', notes: 'Pupuk perkebunan' },
        { code: 'PRD-008', name: 'Semen Curah', category: 'Material', notes: 'Semen industri' },
      ];
      sampleProducts.forEach((p, idx) => {
        batch.set(tenantDoc(tid, 'products', `prd_init_${idx + 1}`), {
          ...p,
          tenantId: tid,
          isActive: true,
          createdBy: profile.uid,
          createdAt: nowTs,
          updatedAt: nowTs,
        });
        added++;
      });
    }

    const existingSup = await getDocs(query(tenantCol(tid, 'suppliers'), limit(1)));
    if (existingSup.empty) {
      const sampleSuppliers = [
        {
          code: 'SUP-001',
          name: 'PT. Borneo Agro Makmur',
          address: 'Jl. Poros Samarinda KM 24',
          city: 'Kutai Kartanegara',
          phone: '0541-772190',
          email: 'logistik@borneoagro.co.id',
          npwp: '02.410.221.3-722.000',
        },
        {
          code: 'SUP-002',
          name: 'CV. Kalimantan Energi Prima',
          address: 'Jl. Soekarno Hatta KM 15',
          city: 'Balikpapan',
          phone: '0542-881022',
          email: 'supply@kalimantanenergi.co.id',
          npwp: '03.112.409.1-721.000',
        },
        {
          code: 'SUP-003',
          name: 'KUD Sawit Sejahtera Mandiri',
          address: 'Desa Sidomulyo Blok C',
          city: 'Penajam Paser Utara',
          phone: '0812-5400-9121',
          email: 'kud.sawit@gmail.com',
          npwp: '',
        },
      ];
      sampleSuppliers.forEach((s, idx) => {
        batch.set(tenantDoc(tid, 'suppliers', `sup_init_${idx + 1}`), {
          ...s,
          tenantId: tid,
          isActive: true,
          createdBy: profile.uid,
          createdAt: nowTs,
          updatedAt: nowTs,
        });
        added++;
      });
    }

    const existingCust = await getDocs(query(tenantCol(tid, 'customers'), limit(1)));
    if (existingCust.empty) {
      const sampleCustomers = [
        {
          code: 'CUS-001',
          name: 'PT. Nusantara Refinery Sejahtera',
          address: 'Kawasan Pelabuhan Kariangau Kav. 07',
          city: 'Balikpapan',
          phone: '0542-890112',
          email: 'receiving@nusantararefinery.co.id',
          npwp: '01.998.120.7-721.000',
        },
        {
          code: 'CUS-002',
          name: 'PT. Pembangkit Bioenergi Timur',
          address: 'Jl. Mulawarman Industri No. 88',
          city: 'Balikpapan',
          phone: '0542-762344',
          email: 'procurement@bioenergitimur.co.id',
          npwp: '01.720.511.2-721.000',
        },
      ];
      sampleCustomers.forEach((c, idx) => {
        batch.set(tenantDoc(tid, 'customers', `cus_init_${idx + 1}`), {
          ...c,
          tenantId: tid,
          isActive: true,
          createdBy: profile.uid,
          createdAt: nowTs,
          updatedAt: nowTs,
        });
        added++;
      });
    }

    const existingVeh = await getDocs(query(tenantCol(tid, 'vehicles'), limit(1)));
    if (existingVeh.empty) {
      const sampleVehicles = [
        { plateNumber: 'KT 8421 LA', vehicleType: 'Tronton', ownerCompany: 'PT. Trans Logistik Borneo', notes: 'Kapasitas 30 Ton' },
        { plateNumber: 'KT 9104 BG', vehicleType: 'Dump Truck', ownerCompany: 'CV. Kalimantan Energi Prima', notes: 'Dump 10 Roda' },
        { plateNumber: 'KT 8029 YZ', vehicleType: 'Truk Double', ownerCompany: 'KUD Sawit Sejahtera Mandiri', notes: 'Angkutan TBS' },
        { plateNumber: 'B 9418 UIV', vehicleType: 'Trailer', ownerCompany: 'PT. Nusantara Refinery Sejahtera', notes: 'Tangki CPO' },
      ];
      sampleVehicles.forEach((v, idx) => {
        batch.set(tenantDoc(tid, 'vehicles', `veh_init_${idx + 1}`), {
          ...v,
          tenantId: tid,
          isActive: true,
          createdBy: profile.uid,
          createdAt: nowTs,
          updatedAt: nowTs,
        });
        added++;
      });
    }

    const existingDrv = await getDocs(query(tenantCol(tid, 'drivers'), limit(1)));
    if (existingDrv.empty) {
      const sampleDrivers = [
        { name: 'Budi Santoso', phone: '0812-5511-2301', address: 'Balikpapan Utara', identityNumber: '6471011205880001', defaultPlate: 'KT 8421 LA', notes: 'SIM B2 Umum' },
        { name: 'Rahmat Hidayat', phone: '0813-4780-9912', address: 'Samarinda Seberang', identityNumber: '6472021908900004', defaultPlate: 'KT 9104 BG', notes: 'SIM B2' },
        { name: 'Slamet Riyadi', phone: '0852-4611-8834', address: 'Penajam', identityNumber: '6409010504850002', defaultPlate: 'KT 8029 YZ', notes: 'SIM B1 Umum' },
      ];
      sampleDrivers.forEach((d, idx) => {
        batch.set(tenantDoc(tid, 'drivers', `drv_init_${idx + 1}`), {
          ...d,
          tenantId: tid,
          isActive: true,
          createdBy: profile.uid,
          createdAt: nowTs,
          updatedAt: nowTs,
        });
        added++;
      });
    }

    if (added > 0) {
      await batch.commit();
      await logAudit({
        action: 'EDIT_DATA',
        targetCollection: 'master_data',
        afterSummary: `Memuat ${added} data master awal perusahaan ${tid}`,
      });
    }
    return added;
  }, [activeTenantId, logAudit, profile]);

  return (
    <DataContext.Provider
      value={{
        companySettings,
        weighingSettings,
        pendingTransactions,
        transactions,
        vehicles,
        drivers,
        products,
        suppliers,
        customers,
        loadingData,
        createFirstWeigh,
        completeSecondWeigh,
        recordTicketPrint,
        cancelTransaction,
        correctTransaction,
        saveCompanySettings,
        saveWeighingSettings,
        logAudit,
        seedInitialMasterData,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
