import React, { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Building2,
  ClipboardList,
  Clock,
  DatabaseBackup,
  FileBarChart2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Scale,
  Settings2,
  Shield,
  ShieldAlert,
  Store,
  Truck,
  UserCircle,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TicketModal } from './components/TicketModal';
import { TransactionDetailModal } from './components/TransactionDetailModal';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DataProvider, useData } from './contexts/DataContext';
import { ScaleProvider } from './contexts/ScaleContext';
import { AuditLogPage } from './pages/AuditLogPage';
import { BackupRestorePage } from './pages/BackupRestorePage';
import { CompanyRegisterPage } from './pages/CompanyRegisterPage';
import { CompanySelectPage } from './pages/CompanySelectPage';
import { CompanySettingsPage } from './pages/CompanySettingsPage';
import { DashboardPage } from './pages/DashboardPage';
import { FirstWeighPage } from './pages/FirstWeighPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { MasterDataPage } from './pages/MasterDataPage';
import { PlatformAdminPage } from './pages/PlatformAdminPage';
import { ProfilePage } from './pages/ProfilePage';
import { ReportsPage } from './pages/ReportsPage';
import { ScaleSettingsPage } from './pages/ScaleSettingsPage';
import { SecondWeighPage } from './pages/SecondWeighPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { UserManagementPage } from './pages/UserManagementPage';
import {
  APP_FULL_TITLE,
  APP_NAME,
  DEFAULT_COMPANY_LOGO,
  NavPage,
  ROLE_LABELS,
  WeighingTransaction,
} from './types/weighbridge';

interface NavGroup {
  label: string;
  items: { id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Operasional Timbangan',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'first-weigh', label: 'Timbang Pertama', icon: ArrowDownToLine },
      { id: 'second-weigh', label: 'Timbang Kedua', icon: ArrowUpFromLine },
      { id: 'pending', label: 'Data Pending', icon: Clock },
      { id: 'transactions', label: 'Semua Transaksi', icon: ClipboardList },
      { id: 'history', label: 'Riwayat Tiket', icon: History },
      { id: 'reports', label: 'Laporan', icon: FileBarChart2 },
    ],
  },
  {
    label: 'Master Data',
    items: [
      { id: 'vehicles', label: 'Data Kendaraan', icon: Truck },
      { id: 'drivers', label: 'Data Sopir', icon: Users },
      { id: 'products', label: 'Jenis Muatan', icon: Package },
      { id: 'suppliers', label: 'Data Supplier', icon: Store },
      { id: 'customers', label: 'Data Customer', icon: Building2 },
    ],
  },
  {
    label: 'Sistem & Administrasi',
    items: [
      { id: 'scale-settings', label: 'Pengaturan Timbangan', icon: Settings2 },
      { id: 'company-settings', label: 'Pengaturan Perusahaan', icon: Building2 },
      { id: 'users', label: 'Manajemen User', icon: UserCog },
      { id: 'audit-log', label: 'Audit Log', icon: ShieldAlert },
      { id: 'backup', label: 'Backup Database', icon: DatabaseBackup },
      { id: 'profile', label: 'Profil Saya', icon: UserCircle },
    ],
  },
];

const PAGE_TITLES: Record<NavPage, string> = {
  dashboard: 'Dashboard',
  'first-weigh': 'Timbang Pertama',
  'second-weigh': 'Timbang Kedua',
  pending: 'Data Pending',
  transactions: 'Semua Transaksi',
  history: 'Riwayat Tiket',
  reports: 'Laporan & Export',
  vehicles: 'Data Kendaraan',
  drivers: 'Data Sopir',
  products: 'Jenis Muatan',
  suppliers: 'Data Supplier',
  customers: 'Data Customer',
  'scale-settings': 'Pengaturan Timbangan',
  'company-settings': 'Pengaturan Perusahaan',
  users: 'Manajemen User',
  'audit-log': 'Audit Log',
  backup: 'Backup Database',
  profile: 'Profil Saya',
  'platform-admin': 'Platform Super Admin',
};

type PublicRoute = 'landing' | 'login' | 'register';
type AuthOverlayMode = 'none' | 'register-company' | 'platform-admin';

function MainShell() {
  const {
    authReady,
    tenantLoading,
    firebaseUser,
    profile,
    memberships,
    activeTenantId,
    activeTenant,
    activeMember,
    isPlatformAdmin,
    selectTenant,
    clearActiveTenant,
    canAccessPage,
    logout,
  } = useAuth();
  const { companySettings, pendingTransactions } = useData();

  const [publicRoute, setPublicRoute] = useState<PublicRoute>('landing');
  const [authOverlay, setAuthOverlay] = useState<AuthOverlayMode>('none');
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [preselectedSecondTicket, setPreselectedSecondTicket] = useState<string | null>(null);
  const [ticketModalTx, setTicketModalTx] = useState<WeighingTransaction | null>(null);
  const [detailModalTx, setDetailModalTx] = useState<WeighingTransaction | null>(null);

  // Reset modals and return to dashboard on tenant switch
  useEffect(() => {
    setActivePage('dashboard');
    setPreselectedSecondTicket(null);
    setTicketModalTx(null);
    setDetailModalTx(null);
  }, [activeTenantId]);

  // Redirect to dashboard if current page is no longer permitted after role update
  useEffect(() => {
    if (
      activeTenant &&
      activeTenant.status !== 'SUSPENDED' &&
      profile &&
      profile.status === 'ACTIVE' &&
      activePage !== 'platform-admin' &&
      !canAccessPage(activePage)
    ) {
      setActivePage('dashboard');
    }
  }, [activePage, activeTenant, canAccessPage, profile]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#0F2A4A] text-white mx-auto flex items-center justify-center">
            <Scale className="w-6 h-6" />
          </div>
          <div className="text-sm font-semibold text-slate-800">Memuat {APP_FULL_TITLE}...</div>
        </div>
      </div>
    );
  }

  // Unauthenticated Public Routes: Landing -> Login / Register Company
  if (!firebaseUser || !profile) {
    if (publicRoute === 'register') {
      return (
        <CompanyRegisterPage
          onBack={() => setPublicRoute('landing')}
          onGoLogin={() => setPublicRoute('login')}
        />
      );
    }
    if (publicRoute === 'login') {
      return (
        <LoginPage
          onBackToLanding={() => setPublicRoute('landing')}
          onGoRegisterCompany={() => setPublicRoute('register')}
        />
      );
    }
    return (
      <LandingPage
        onGoLogin={() => setPublicRoute('login')}
        onGoRegister={() => setPublicRoute('register')}
      />
    );
  }

  // Authenticated Overlay: Register Additional Company
  if (authOverlay === 'register-company') {
    return (
      <CompanyRegisterPage
        onBack={() => setAuthOverlay('none')}
        onRegistered={() => setAuthOverlay('none')}
      />
    );
  }

  // Authenticated Overlay: Platform Super Admin Console
  if (authOverlay === 'platform-admin' && isPlatformAdmin) {
    return (
      <PlatformAdminPage
        onBackToWorkspace={() => setAuthOverlay('none')}
        onOpenRegisterCompany={() => setAuthOverlay('register-company')}
        onEnterCompany={(tid) => {
          selectTenant(tid);
          setAuthOverlay('none');
        }}
      />
    );
  }

  // No active company selected yet -> Show Multi-Company Selector
  if (!activeTenantId) {
    return (
      <CompanySelectPage
        onOpenRegisterCompany={() => setAuthOverlay('register-company')}
        onOpenPlatformAdmin={isPlatformAdmin ? () => setAuthOverlay('platform-admin') : undefined}
      />
    );
  }

  if (tenantLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#0F2A4A] text-white mx-auto flex items-center justify-center">
            <Building2 className="w-6 h-6" />
          </div>
          <div className="text-sm font-semibold text-slate-800">
            Memuat Ruang Data Perusahaan ({activeTenantId})...
          </div>
        </div>
      </div>
    );
  }

  // Suspended Company Lockout Screen (enforced both here and at Firestore Security Rules)
  if (!activeTenant || activeTenant.status === 'SUSPENDED') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-red-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Perusahaan Dinonaktifkan</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Akses operasional untuk{' '}
            <strong>{activeTenant?.officialName || activeTenantId}</strong> sedang berstatus{' '}
            <strong>DINONAKTIFKAN</strong>. Seluruh data tetap tersimpan aman. Hubungi Platform Super Admin untuk aktivasi kembali.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            {memberships.length > 1 && (
              <button
                type="button"
                onClick={clearActiveTenant}
                className="px-4 py-2 text-xs font-semibold text-[#0F2A4A] bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Pilih Perusahaan Lain
              </button>
            )}
            {isPlatformAdmin && (
              <button
                type="button"
                onClick={() => setAuthOverlay('platform-admin')}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                Buka Konsol Platform Admin
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg"
            >
              Keluar (Logout)
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Inactive Member Lockout Screen
  if (!activeMember || activeMember.status === 'INACTIVE') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-red-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Akses Anggota Dinonaktifkan</h1>
          <p className="text-sm text-slate-600">
            Akun <strong>{profile.email}</strong> berstatus NONAKTIF di{' '}
            <strong>{activeTenant.officialName}</strong>. Hubungi Super Admin Perusahaan Anda untuk mengaktifkan kembali akses.
          </p>
          <div className="flex justify-center gap-2.5">
            {memberships.length > 1 && (
              <button
                type="button"
                onClick={clearActiveTenant}
                className="px-4 py-2.5 text-xs font-semibold text-[#0F2A4A] bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Ganti Perusahaan
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg"
            >
              Keluar (Logout)
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navigate = (page: NavPage) => {
    if (canAccessPage(page)) {
      setActivePage(page);
      setMobileMenuOpen(false);
    }
  };

  const handleSelectSecondWeigh = (tx: WeighingTransaction) => {
    setPreselectedSecondTicket(tx.ticketNumber);
    navigate('second-weigh');
  };

  const renderSidebarContent = () => (
    <div className="h-full flex flex-col bg-[#0B1F3A] text-slate-200">
      {/* Active Company Identity Header */}
      <div className="px-4 py-4 border-b border-[#19375F] space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src={companySettings.logoUrl || activeTenant.logoUrl || DEFAULT_COMPANY_LOGO}
              alt={companySettings.officialName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate leading-tight">
              {companySettings.officialName || activeTenant.officialName}
            </div>
            <div className="text-[11px] font-mono-tabular text-emerald-400 truncate mt-0.5">
              {activeTenant.companyCode} · {APP_NAME}
            </div>
          </div>
        </div>

        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              clearActiveTenant();
            }}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 bg-[#132E52] hover:bg-[#1B3D6B] rounded-md transition-colors"
            title="Ganti Perusahaan atau Daftar Baru"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Ganti Perusahaan
          </button>
          {isPlatformAdmin && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setAuthOverlay('platform-admin');
              }}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/25 rounded-md transition-colors"
              title="Konsol Platform Super Admin"
            >
              <Shield className="w-3.5 h-3.5" />
              Platform
            </button>
          )}
        </div>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5" aria-label="Navigasi Utama">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => canAccessPage(item.id));
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.label}>
              <div className="px-3 mb-1.5 text-[11px] font-semibold text-slate-400 tracking-wide">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-emerald-600 text-white font-semibold'
                          : 'text-slate-300 hover:bg-[#132E52] hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'pending' && pendingTransactions.length > 0 && (
                        <span
                          className={`font-mono-tabular text-[11px] font-bold ${
                            active ? 'text-white' : 'text-amber-300'
                          }`}
                        >
                          {pendingTransactions.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Bottom User & Logout */}
      <div className="p-3 border-t border-[#19375F] space-y-2">
        <div className="px-2.5 py-1.5">
          <div className="text-xs font-semibold text-white truncate">{profile.fullName}</div>
          <div className="text-[11px] text-slate-400 truncate">
            {ROLE_LABELS[profile.role]} · {profile.username}
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-red-300 hover:text-white hover:bg-red-600/20 rounded-lg transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Fixed Sidebar (260px) */}
      <aside className="hidden lg:block w-[260px] shrink-0 fixed inset-y-0 left-0 z-30 no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div className="w-[260px] h-full shadow-2xl">{renderSidebarContent()}</div>
          <div
            className="flex-1 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-[260px] min-w-0 flex flex-col min-h-screen">
        {/* Clean Contextual Top Bar showing Active Company Identity */}
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-bold text-[#0F2A4A] truncate max-w-[180px] sm:max-w-[260px]">
                {companySettings.officialName || activeTenant.officialName}
              </span>
              <span className="hidden sm:inline font-mono-tabular text-[11px] font-semibold text-emerald-700 shrink-0">
                ({activeTenant.companyCode})
              </span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-700 truncate">
                {PAGE_TITLES[activePage]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
              {profile.fullName} ·{' '}
              <strong className="text-slate-800">{ROLE_LABELS[profile.role]}</strong>
            </span>
            {canAccessPage('first-weigh') && activePage !== 'first-weigh' && (
              <button
                type="button"
                onClick={() => navigate('first-weigh')}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F2A4A] hover:bg-[#163A63] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                + Timbang Pertama
              </button>
            )}
          </div>
        </header>

        {/* Active Page Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1440px] w-full mx-auto">
          {activePage === 'dashboard' && (
            <DashboardPage
              onNavigate={navigate}
              onSelectSecondWeigh={handleSelectSecondWeigh}
              onInspectTransaction={setDetailModalTx}
              onPrintTicket={setTicketModalTx}
            />
          )}
          {activePage === 'first-weigh' && (
            <FirstWeighPage onNavigate={navigate} onPrintTicket={setTicketModalTx} />
          )}
          {activePage === 'second-weigh' && (
            <SecondWeighPage
              preselectedTicket={preselectedSecondTicket}
              onClearPreselected={() => setPreselectedSecondTicket(null)}
              onNavigate={navigate}
              onPrintTicket={setTicketModalTx}
            />
          )}
          {activePage === 'pending' && (
            <TransactionsPage
              mode="pending"
              onSelectSecondWeigh={handleSelectSecondWeigh}
              onInspectTransaction={setDetailModalTx}
              onPrintTicket={setTicketModalTx}
            />
          )}
          {activePage === 'transactions' && (
            <TransactionsPage
              mode="transactions"
              onSelectSecondWeigh={handleSelectSecondWeigh}
              onInspectTransaction={setDetailModalTx}
              onPrintTicket={setTicketModalTx}
            />
          )}
          {activePage === 'history' && (
            <TransactionsPage
              mode="history"
              onSelectSecondWeigh={handleSelectSecondWeigh}
              onInspectTransaction={setDetailModalTx}
              onPrintTicket={setTicketModalTx}
            />
          )}
          {activePage === 'reports' && (
            <ReportsPage
              onInspectTransaction={setDetailModalTx}
              onPrintTicket={setTicketModalTx}
            />
          )}
          {activePage === 'vehicles' && <MasterDataPage entity="vehicles" />}
          {activePage === 'drivers' && <MasterDataPage entity="drivers" />}
          {activePage === 'products' && <MasterDataPage entity="products" />}
          {activePage === 'suppliers' && <MasterDataPage entity="suppliers" />}
          {activePage === 'customers' && <MasterDataPage entity="customers" />}
          {activePage === 'scale-settings' && <ScaleSettingsPage />}
          {activePage === 'company-settings' && <CompanySettingsPage />}
          {activePage === 'users' && <UserManagementPage />}
          {activePage === 'audit-log' && <AuditLogPage />}
          {activePage === 'backup' && <BackupRestorePage />}
          {activePage === 'profile' && <ProfilePage />}
        </main>
      </div>

      {/* Global Official Ticket Preview & Print Modal */}
      <TicketModal transaction={ticketModalTx} onClose={() => setTicketModalTx(null)} />

      {/* Global Transaction Detail / Supervisor Correction / Cancel Modal */}
      <TransactionDetailModal
        transaction={detailModalTx}
        onClose={() => setDetailModalTx(null)}
        onPrintTicket={(tx) => {
          setDetailModalTx(null);
          setTicketModalTx(tx);
        }}
        onContinueSecondWeigh={canAccessPage('second-weigh') ? handleSelectSecondWeigh : undefined}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <DataProvider>
          <ScaleProvider>
            <MainShell />
          </ScaleProvider>
        </DataProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
