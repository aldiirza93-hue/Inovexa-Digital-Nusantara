import React, { useMemo, useState } from 'react';
import { Edit2, Plus, Power, Search, X } from 'lucide-react';
import { serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { handleFirestoreError, OperationType, tenantDoc } from '../lib/firebase';
import { generateDocId, sanitizePlate } from '../lib/formatters';
import { Driver, Party, Product, Vehicle, VEHICLE_TYPES, VehicleType } from '../types/weighbridge';

export type MasterEntityType = 'vehicles' | 'drivers' | 'products' | 'suppliers' | 'customers';

interface MasterDataPageProps {
  entity: MasterEntityType;
}

const META: Record<MasterEntityType, { title: string; subtitle: string; addLabel: string; prefix: string }> = {
  vehicles: {
    title: 'Master Data Kendaraan',
    subtitle: 'Kelola daftar truk dan plat nomor yang dapat digunakan kembali pada setiap penimbangan',
    addLabel: 'Tambah Kendaraan',
    prefix: 'veh',
  },
  drivers: {
    title: 'Master Data Sopir',
    subtitle: 'Kelola profil sopir, nomor HP, dan kendaraan yang biasa dikemudikan',
    addLabel: 'Tambah Sopir',
    prefix: 'drv',
  },
  products: {
    title: 'Master Jenis Muatan',
    subtitle: 'Kelola daftar komoditas & material seperti Kelapa Sawit, CPO, Kernel, Batu Bara, dll.',
    addLabel: 'Tambah Jenis Muatan',
    prefix: 'prd',
  },
  suppliers: {
    title: 'Master Data Supplier',
    subtitle: 'Kelola daftar supplier pemasok komoditas dan material ke WeighTech',
    addLabel: 'Tambah Supplier',
    prefix: 'sup',
  },
  customers: {
    title: 'Master Data Customer',
    subtitle: 'Kelola daftar customer penerima barang keluar dari WeighTech',
    addLabel: 'Tambah Customer',
    prefix: 'cus',
  },
};

export function MasterDataPage({ entity }: MasterDataPageProps) {
  const { profile, activeTenantId, hasRole } = useAuth();
  const { companySettings, vehicles, drivers, products, suppliers, customers, logAudit } = useData();

  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Unified form fields
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('Tronton');
  const [ownerCompany, setOwnerCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [email, setEmail] = useState('');
  const [npwp, setNpwp] = useState('');
  const [identityNumber, setIdentityNumber] = useState('');
  const [defaultPlate, setDefaultPlate] = useState('');
  const [category, setCategory] = useState('');
  const [notes, setNotes] = useState('');

  const canCreate =
    hasRole('SUPER_ADMIN', 'ADMIN') ||
    (hasRole('OPERATOR') && (entity === 'vehicles' || entity === 'drivers'));
  const canEdit = hasRole('SUPER_ADMIN', 'ADMIN');

  const openCreateModal = () => {
    setEditingId(null);
    setCode(
      entity === 'suppliers'
        ? `SUP-${String(suppliers.length + 1).padStart(3, '0')}`
        : entity === 'customers'
        ? `CUS-${String(customers.length + 1).padStart(3, '0')}`
        : entity === 'products'
        ? `PRD-${String(products.length + 1).padStart(3, '0')}`
        : ''
    );
    setName('');
    setPlateNumber('');
    setVehicleType('Tronton');
    setOwnerCompany('');
    setPhone('');
    setAddress('');
    setCity('');
    setEmail('');
    setNpwp('');
    setIdentityNumber('');
    setDefaultPlate('');
    setCategory('');
    setNotes('');
    setError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: Vehicle | Driver | Product | Party) => {
    setEditingId(item.id);
    setError(null);
    if (entity === 'vehicles') {
      const v = item as Vehicle;
      setPlateNumber(v.plateNumber);
      setVehicleType(v.vehicleType);
      setOwnerCompany(v.ownerCompany || '');
      setNotes(v.notes || '');
    } else if (entity === 'drivers') {
      const d = item as Driver;
      setName(d.name);
      setPhone(d.phone || '');
      setAddress(d.address || '');
      setIdentityNumber(d.identityNumber || '');
      setDefaultPlate(d.defaultPlate || '');
      setNotes(d.notes || '');
    } else if (entity === 'products') {
      const p = item as Product;
      setCode(p.code);
      setName(p.name);
      setCategory(p.category || '');
      setNotes(p.notes || '');
    } else {
      const p = item as Party;
      setCode(p.code);
      setName(p.name);
      setAddress(p.address || '');
      setCity(p.city || '');
      setPhone(p.phone || '');
      setEmail(p.email || '');
      setNpwp(p.npwp || '');
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeTenantId) return;
    setSaving(true);
    setError(null);

    try {
      const docId = editingId || generateDocId(META[entity].prefix);
      const ref = tenantDoc(activeTenantId, entity, docId);
      const nowTs = serverTimestamp();

      let payload: Record<string, unknown> = {};
      let labelSummary = '';

      if (entity === 'vehicles') {
        const cleanPlate = sanitizePlate(plateNumber);
        if (cleanPlate.length < 3) throw new Error('Plat nomor minimal 3 karakter.');
        payload = {
          plateNumber: cleanPlate.slice(0, 24),
          vehicleType,
          ownerCompany: ownerCompany.trim().slice(0, 160),
          notes: notes.trim().slice(0, 400),
        };
        labelSummary = `${cleanPlate} (${vehicleType})`;
      } else if (entity === 'drivers') {
        if (name.trim().length < 2) throw new Error('Nama sopir minimal 2 karakter.');
        payload = {
          name: name.trim().slice(0, 120),
          phone: phone.trim().slice(0, 30),
          address: address.trim().slice(0, 300),
          identityNumber: identityNumber.trim().slice(0, 40),
          defaultPlate: sanitizePlate(defaultPlate).slice(0, 24),
          notes: notes.trim().slice(0, 400),
        };
        labelSummary = name.trim();
      } else if (entity === 'products') {
        if (code.trim().length < 2 || name.trim().length < 2) {
          throw new Error('Kode dan nama jenis muatan minimal 2 karakter.');
        }
        payload = {
          code: code.trim().toUpperCase().slice(0, 30),
          name: name.trim().slice(0, 120),
          category: category.trim().slice(0, 80),
          notes: notes.trim().slice(0, 400),
        };
        labelSummary = `${code.trim()} - ${name.trim()}`;
      } else {
        if (code.trim().length < 2 || name.trim().length < 2) {
          throw new Error('Kode dan nama minimal 2 karakter.');
        }
        payload = {
          code: code.trim().toUpperCase().slice(0, 30),
          name: name.trim().slice(0, 160),
          address: address.trim().slice(0, 300),
          city: city.trim().slice(0, 100),
          phone: phone.trim().slice(0, 40),
          email: email.trim().slice(0, 160),
          npwp: npwp.trim().slice(0, 40),
        };
        labelSummary = `${code.trim()} - ${name.trim()}`;
      }

      if (editingId) {
        await updateDoc(ref, { ...payload, tenantId: activeTenantId, updatedAt: nowTs });
        await logAudit({
          action: 'EDIT_DATA',
          targetCollection: entity,
          targetId: docId,
          afterSummary: `Memperbarui data ${entity}: ${labelSummary}`,
        });
      } else {
        await setDoc(ref, {
          ...payload,
          tenantId: activeTenantId,
          isActive: true,
          createdBy: profile.uid,
          createdAt: nowTs,
          updatedAt: nowTs,
        });
        await logAudit({
          action: 'EDIT_DATA',
          targetCollection: entity,
          targetId: docId,
          afterSummary: `Menambahkan data ${entity}: ${labelSummary}`,
        });
      }
      setModalOpen(false);
    } catch (err) {
      if (err instanceof Error && !err.message.includes('permission')) {
        setError(err.message);
      } else {
        handleFirestoreError(
          err,
          editingId ? OperationType.UPDATE : OperationType.CREATE,
          `tenants/${activeTenantId}/${entity}`
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (id: string, currentActive: boolean, label: string) => {
    if (!activeTenantId) return;
    try {
      await updateDoc(tenantDoc(activeTenantId, entity, id), {
        tenantId: activeTenantId,
        isActive: !currentActive,
        updatedAt: serverTimestamp(),
      });
      await logAudit({
        action: 'EDIT_DATA',
        targetCollection: entity,
        targetId: id,
        afterSummary: `${!currentActive ? 'Mengaktifkan' : 'Menonaktifkan'} ${entity}: ${label}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tenants/${activeTenantId}/${entity}/${id}`);
    }
  };

  const q = search.trim().toLowerCase();

  const filteredVehicles = useMemo(
    () =>
      vehicles.filter((v) => {
        if (!showInactive && !v.isActive) return false;
        if (!q) return true;
        return (
          v.plateNumber.toLowerCase().includes(q) ||
          v.vehicleType.toLowerCase().includes(q) ||
          (v.ownerCompany || '').toLowerCase().includes(q)
        );
      }),
    [q, showInactive, vehicles]
  );

  const filteredDrivers = useMemo(
    () =>
      drivers.filter((d) => {
        if (!showInactive && !d.isActive) return false;
        if (!q) return true;
        return (
          d.name.toLowerCase().includes(q) ||
          (d.phone || '').toLowerCase().includes(q) ||
          (d.defaultPlate || '').toLowerCase().includes(q)
        );
      }),
    [drivers, q, showInactive]
  );

  const filteredProducts = useMemo(
    () =>
      products.filter((p) => {
        if (!showInactive && !p.isActive) return false;
        if (!q) return true;
        return (
          p.code.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q)
        );
      }),
    [products, q, showInactive]
  );

  const filteredParties = useMemo(() => {
    const list = entity === 'suppliers' ? suppliers : customers;
    return list.filter((p) => {
      if (!showInactive && !p.isActive) return false;
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        (p.city || '').toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q)
      );
    });
  }, [customers, entity, q, showInactive, suppliers]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{META[entity].title}</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {META[entity].subtitle} — <span className="font-medium text-slate-700">{companySettings.officialName}</span>
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {META[entity].addLabel}
          </button>
        )}
      </div>

      {/* Search & Active Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari data..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="rounded border-slate-300"
          />
          Tampilkan data nonaktif
        </label>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {entity === 'vehicles' && (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="text-left py-3 px-4 font-semibold">Plat Nomor</th>
                  <th className="text-left py-3 px-4 font-semibold">Jenis Kendaraan</th>
                  <th className="text-left py-3 px-4 font-semibold">Pemilik / Transportasi</th>
                  <th className="text-left py-3 px-4 font-semibold">Keterangan</th>
                  <th className="text-left py-3 px-4 font-semibold">Status</th>
                  {canEdit && <th className="text-right py-3 px-4 font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVehicles.length === 0 ? (
                  <EmptyRow colSpan={canEdit ? 6 : 5} />
                ) : (
                  filteredVehicles.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-tabular font-bold text-[#0F2A4A]">
                        {v.plateNumber}
                      </td>
                      <td className="py-3 px-4 text-slate-800">{v.vehicleType}</td>
                      <td className="py-3 px-4 text-slate-700">{v.ownerCompany || '-'}</td>
                      <td className="py-3 px-4 text-slate-500 text-xs">{v.notes || '-'}</td>
                      <td className="py-3 px-4">
                        <ActiveLabel active={v.isActive} />
                      </td>
                      {canEdit && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <RowActions
                            active={v.isActive}
                            onEdit={() => openEditModal(v)}
                            onToggle={() => handleToggleActive(v.id, v.isActive, v.plateNumber)}
                          />
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {entity === 'drivers' && (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="text-left py-3 px-4 font-semibold">Nama Sopir</th>
                  <th className="text-left py-3 px-4 font-semibold">Nomor HP</th>
                  <th className="text-left py-3 px-4 font-semibold">Plat Biasa</th>
                  <th className="text-left py-3 px-4 font-semibold">No. Identitas</th>
                  <th className="text-left py-3 px-4 font-semibold">Alamat</th>
                  <th className="text-left py-3 px-4 font-semibold">Status</th>
                  {canEdit && <th className="text-right py-3 px-4 font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDrivers.length === 0 ? (
                  <EmptyRow colSpan={canEdit ? 7 : 6} />
                ) : (
                  filteredDrivers.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">{d.name}</td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-700">{d.phone || '-'}</td>
                      <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0F2A4A]">
                        {d.defaultPlate || '-'}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600">
                        {d.identityNumber || '-'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{d.address || '-'}</td>
                      <td className="py-3 px-4">
                        <ActiveLabel active={d.isActive} />
                      </td>
                      {canEdit && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <RowActions
                            active={d.isActive}
                            onEdit={() => openEditModal(d)}
                            onToggle={() => handleToggleActive(d.id, d.isActive, d.name)}
                          />
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {entity === 'products' && (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="text-left py-3 px-4 font-semibold">Kode</th>
                  <th className="text-left py-3 px-4 font-semibold">Nama Jenis Muatan</th>
                  <th className="text-left py-3 px-4 font-semibold">Kategori</th>
                  <th className="text-left py-3 px-4 font-semibold">Keterangan</th>
                  <th className="text-left py-3 px-4 font-semibold">Status</th>
                  {canEdit && <th className="text-right py-3 px-4 font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.length === 0 ? (
                  <EmptyRow colSpan={canEdit ? 6 : 5} />
                ) : (
                  filteredProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0F2A4A]">
                        {p.code}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{p.name}</td>
                      <td className="py-3 px-4 text-slate-700">{p.category || '-'}</td>
                      <td className="py-3 px-4 text-xs text-slate-500">{p.notes || '-'}</td>
                      <td className="py-3 px-4">
                        <ActiveLabel active={p.isActive} />
                      </td>
                      {canEdit && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <RowActions
                            active={p.isActive}
                            onEdit={() => openEditModal(p)}
                            onToggle={() => handleToggleActive(p.id, p.isActive, p.name)}
                          />
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {(entity === 'suppliers' || entity === 'customers') && (
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="text-left py-3 px-4 font-semibold">Kode</th>
                  <th className="text-left py-3 px-4 font-semibold">
                    Nama {entity === 'suppliers' ? 'Supplier' : 'Customer'}
                  </th>
                  <th className="text-left py-3 px-4 font-semibold">Kota / Alamat</th>
                  <th className="text-left py-3 px-4 font-semibold">Kontak</th>
                  <th className="text-left py-3 px-4 font-semibold">NPWP</th>
                  <th className="text-left py-3 px-4 font-semibold">Status</th>
                  {canEdit && <th className="text-right py-3 px-4 font-semibold">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredParties.length === 0 ? (
                  <EmptyRow colSpan={canEdit ? 7 : 6} />
                ) : (
                  filteredParties.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0F2A4A]">
                        {p.code}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{p.name}</td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800">{p.city || '-'}</div>
                        <div className="text-xs text-slate-500 max-w-xs truncate">{p.address || '-'}</div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="font-mono-tabular text-slate-800">{p.phone || '-'}</div>
                        <div className="text-slate-500">{p.email || '-'}</div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600">
                        {p.npwp || '-'}
                      </td>
                      <td className="py-3 px-4">
                        <ActiveLabel active={p.isActive} />
                      </td>
                      {canEdit && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <RowActions
                            active={p.isActive}
                            onEdit={() => openEditModal(p)}
                            onToggle={() => handleToggleActive(p.id, p.isActive, p.name)}
                          />
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                {editingId ? `Edit ${META[entity].title}` : META[entity].addLabel}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {error}
                </div>
              )}

              {entity === 'vehicles' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Plat Nomor *</label>
                    <input
                      type="text"
                      required
                      value={plateNumber}
                      onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                      placeholder="KT 8421 LA"
                      className="w-full px-3 py-2 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kendaraan *</label>
                    <select
                      value={vehicleType}
                      onChange={(e) => setVehicleType(e.target.value as VehicleType)}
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
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nama Pemilik / Perusahaan Transportasi
                    </label>
                    <input
                      type="text"
                      value={ownerCompany}
                      onChange={(e) => setOwnerCompany(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              )}

              {entity === 'drivers' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Sopir *</label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor HP</label>
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Plat Kendaraan Biasa
                      </label>
                      <input
                        type="text"
                        value={defaultPlate}
                        onChange={(e) => setDefaultPlate(e.target.value.toUpperCase())}
                        placeholder="KT 8421 LA"
                        className="w-full px-3 py-2 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        No. Identitas / KTP (Opsional)
                      </label>
                      <input
                        type="text"
                        value={identityNumber}
                        onChange={(e) => setIdentityNumber(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              )}

              {entity === 'products' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Kode *</label>
                      <input
                        type="text"
                        required
                        value={code}
                        onChange={(e) => setCode(e.target.value.toUpperCase())}
                        className="w-full px-3 py-2 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nama Jenis Muatan *
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Kelapa Sawit / CPO / Batu Bara"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
                    <input
                      type="text"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="Perkebunan / Energi / Material"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              )}

              {(entity === 'suppliers' || entity === 'customers') && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Kode *</label>
                      <input
                        type="text"
                        required
                        value={code}
                        onChange={(e) => setCode(e.target.value.toUpperCase())}
                        className="w-full px-3 py-2 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nama {entity === 'suppliers' ? 'Supplier' : 'Customer'} *
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Kota</label>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Telepon</label>
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">NPWP (Opsional)</label>
                      <input
                        type="text"
                        value={npwp}
                        onChange={(e) => setNpwp(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg disabled:opacity-50"
              >
                {saving ? 'Menyimpan...' : 'Simpan Data'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function ActiveLabel({ active }: { active: boolean }) {
  return (
    <span className={`text-xs font-semibold ${active ? 'text-emerald-700' : 'text-slate-400'}`}>
      {active ? 'Aktif' : 'Nonaktif'}
    </span>
  );
}

function EmptyRow({ colSpan }: { colSpan: number }) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-10 text-center text-sm text-slate-500">
        Belum ada data tersedia.
      </td>
    </tr>
  );
}

function RowActions({
  active,
  onEdit,
  onToggle,
}: {
  active: boolean;
  onEdit: () => void;
  onToggle: () => void;
}) {
  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={onEdit}
        className="p-1.5 text-slate-500 hover:text-[#0F2A4A] rounded"
        title="Edit"
      >
        <Edit2 className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={onToggle}
        className={`p-1.5 rounded ${
          active ? 'text-slate-500 hover:text-red-600' : 'text-slate-400 hover:text-emerald-600'
        }`}
        title={active ? 'Nonaktifkan' : 'Aktifkan'}
      >
        <Power className="w-4 h-4" />
      </button>
    </div>
  );
}
