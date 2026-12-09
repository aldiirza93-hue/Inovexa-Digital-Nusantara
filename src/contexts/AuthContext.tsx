import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleAuthProvider,
  handleFirestoreError,
  isPlatformAdminEmail,
  OperationType,
  rememberUsernameEmail,
  resolveCachedUsernameEmail,
} from '../lib/firebase';
import { generateDocId, toInviteKey } from '../lib/formatters';
import {
  CompanyRegistrationInput,
  ensureLegacyTenantBootstrapped,
  registerNewCompany,
  RegistrationResult,
} from '../lib/tenantRegistration';
import {
  NavPage,
  ROLE_ALLOWED_PAGES,
  TenantCompany,
  TenantMember,
  UserMembership,
  UserProfile,
  UserRole,
} from '../types/weighbridge';

const ACTIVE_TENANT_STORAGE_KEY = 'weightech_active_tenant_id';

interface AuthContextValue {
  firebaseUser: User | null;
  globalProfile: UserProfile | null;
  profile: UserProfile | null;
  memberships: UserMembership[];
  activeTenantId: string | null;
  activeTenant: TenantCompany | null;
  activeMember: TenantMember | null;
  isPlatformAdmin: boolean;
  authReady: boolean;
  tenantLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (emailOrUsername: string, password: string) => Promise<void>;
  registerCompanyWithEmail: (
    ownerEmail: string,
    ownerPassword: string,
    input: CompanyRegistrationInput
  ) => Promise<RegistrationResult>;
  registerCompanyWithGoogle: (input: CompanyRegistrationInput) => Promise<RegistrationResult>;
  registerCompanyForCurrentUser: (input: CompanyRegistrationInput) => Promise<RegistrationResult>;
  selectTenant: (tenantId: string) => void;
  clearActiveTenant: () => void;
  refreshMemberships: () => Promise<UserMembership[]>;
  logout: () => Promise<void>;
  updateOwnProfile: (fullName: string, username: string) => Promise<void>;
  changeOwnPassword: (newPassword: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  canAccessPage: (page: NavPage) => boolean;
  hasRole: (...roles: UserRole[]) => boolean;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function writeTenantAuthAuditLog(
  tenantId: string | null,
  profile: { uid: string; fullName: string; role: UserRole },
  action: 'LOGIN' | 'LOGOUT' | 'EDIT_DATA',
  reason = ''
) {
  if (!tenantId) return;
  try {
    const logId = generateDocId('log');
    await setDoc(doc(db, 'tenants', tenantId, 'audit_logs', logId), {
      tenantId,
      actorUid: profile.uid,
      actorName: profile.fullName,
      actorRole: profile.role,
      action,
      ticketNumber: '',
      targetCollection: 'members',
      targetId: profile.uid,
      beforeSummary: '',
      afterSummary:
        action === 'LOGIN'
          ? 'Pengguna masuk ke workspace perusahaan'
          : action === 'LOGOUT'
          ? 'Pengguna keluar dari sistem'
          : reason,
      reason,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Tenant audit log write skipped:', err);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [globalProfile, setGlobalProfile] = useState<UserProfile | null>(null);
  const [memberships, setMemberships] = useState<UserMembership[]>([]);
  const [activeTenantId, setActiveTenantId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(ACTIVE_TENANT_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [activeTenant, setActiveTenant] = useState<TenantCompany | null>(null);
  const [activeMember, setActiveMember] = useState<TenantMember | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [tenantLoading, setTenantLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncInFlightRef = useRef<Map<string, Promise<UserProfile>>>(new Map());
  const autoSelectHandledRef = useRef<string | null>(null);

  const selectTenant = useCallback((tenantId: string) => {
    setActiveTenantId(tenantId);
    try {
      sessionStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, tenantId);
    } catch {
      // ignore storage errors
    }
  }, []);

  const clearActiveTenant = useCallback(() => {
    setActiveTenantId(null);
    setActiveTenant(null);
    setActiveMember(null);
    try {
      sessionStorage.removeItem(ACTIVE_TENANT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  /** Claim any pending multi-tenant invitations addressed to this user's email */
  const claimPendingInvites = useCallback(async (user: User, prof: UserProfile) => {
    const emailKey = toInviteKey(user.email || '');
    if (!emailKey) return;
    try {
      const pendingSnap = await getDocs(collection(db, 'pending_invites', emailKey, 'tenants'));
      if (pendingSnap.empty) return;

      for (const pendingDoc of pendingSnap.docs) {
        const inv = pendingDoc.data();
        const tenantId = pendingDoc.id;
        try {
          const tenantInviteRef = doc(db, 'tenants', tenantId, 'invites', emailKey);
          const tenantInviteSnap = await getDoc(tenantInviteRef);
          if (!tenantInviteSnap.exists()) {
            await deleteDoc(pendingDoc.ref).catch(() => {});
            continue;
          }
          const invData = tenantInviteSnap.data();
          const role = (invData.role || inv.role || 'OPERATOR') as UserRole;
          const nowTs = serverTimestamp();

          const memberRef = doc(db, 'tenants', tenantId, 'members', user.uid);
          const memberSnap = await getDoc(memberRef);
          if (!memberSnap.exists()) {
            await setDoc(memberRef, {
              uid: user.uid,
              tenantId,
              fullName: (invData.fullName || prof.fullName || user.displayName || 'User').slice(0, 120),
              username: (invData.username || prof.username || emailKey.split('@')[0]).slice(0, 60),
              email: emailKey,
              phone: (invData.phone || prof.phone || '').slice(0, 30),
              role,
              status: 'ACTIVE',
              joinedAt: nowTs,
              lastLoginAt: nowTs,
              updatedAt: nowTs,
            });
          }

          await setDoc(
            doc(db, 'users', user.uid, 'memberships', tenantId),
            {
              tenantId,
              companyCode: inv.companyCode || tenantId,
              companyName: inv.companyName || tenantId,
              shortName: inv.shortName || '',
              logoUrl: inv.logoUrl || '',
              role,
              status: 'ACTIVE',
              joinedAt: nowTs,
              updatedAt: nowTs,
            },
            { merge: true }
          );

          await deleteDoc(tenantInviteRef).catch(() => {});
          await deleteDoc(pendingDoc.ref).catch(() => {});
        } catch (claimErr) {
          console.warn(`Could not claim invite for tenant ${tenantId}:`, claimErr);
        }
      }
    } catch {
      // No pending invites or not yet created
    }
  }, []);

  const syncUserProfile = useCallback(
    async (user: User, isFreshLogin = false): Promise<UserProfile> => {
      const existingSync = syncInFlightRef.current.get(user.uid);
      if (existingSync) {
        return existingSync;
      }

      const task = (async (): Promise<UserProfile> => {
        const userRef = doc(db, 'users', user.uid);
        const email = (user.email || '').trim().toLowerCase();
        const isBootstrapPlatform = isPlatformAdminEmail(email);

        let defaultName = (user.displayName || email.split('@')[0] || 'Operator WeighTech')
          .trim()
          .slice(0, 120);
        let defaultUsername = (email.split('@')[0] || `user_${user.uid.slice(0, 6)}`)
          .replace(/[^a-zA-Z0-9._-]/g, '')
          .trim()
          .slice(0, 60);

        if (defaultName.length < 2) defaultName = 'Operator WeighTech';
        if (defaultUsername.length < 2) defaultUsername = `op_${user.uid.slice(0, 6)}`;

        let operation: OperationType = OperationType.WRITE;

        try {
          const { profile: resultProfile, created } = await runTransaction(db, async (tx) => {
            const snap = await tx.get(userRef);
            if (snap.exists()) {
              operation = OperationType.UPDATE;
              const existingData = snap.data() as UserProfile;
              const updates: Record<string, unknown> = {};
              if (isBootstrapPlatform && !existingData.isPlatformAdmin) {
                updates.isPlatformAdmin = true;
                updates.role = 'SUPER_ADMIN';
                updates.status = 'ACTIVE';
              }
              if (isFreshLogin) {
                updates.lastLoginAt = serverTimestamp();
              }
              if (Object.keys(updates).length > 0) {
                updates.updatedAt = serverTimestamp();
                tx.update(userRef, updates);
              }
              return {
                created: false,
                profile: {
                  ...existingData,
                  ...(isBootstrapPlatform ? { isPlatformAdmin: true, status: 'ACTIVE' as const } : {}),
                },
              };
            }

            operation = OperationType.CREATE;
            const newProfilePayload = {
              uid: user.uid,
              fullName: defaultName,
              username: defaultUsername,
              email,
              phone: '',
              role: (isBootstrapPlatform ? 'SUPER_ADMIN' : 'OPERATOR') as UserRole,
              status: 'ACTIVE' as const,
              isPlatformAdmin: isBootstrapPlatform,
              createdAt: serverTimestamp(),
              lastLoginAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            tx.set(userRef, newProfilePayload);
            return {
              created: true,
              profile: {
                ...newProfilePayload,
                createdAt: null,
                lastLoginAt: null,
                updatedAt: null,
              } as UserProfile,
            };
          });

          rememberUsernameEmail(resultProfile.username, resultProfile.email);

          // Claim any pending invitations for this email
          await claimPendingInvites(user, resultProfile);

          // Bootstrap legacy LEA-0001 tenant for Platform Super Admins without deleting legacy data
          if (isBootstrapPlatform) {
            try {
              await ensureLegacyTenantBootstrapped(user);
            } catch (bootErr) {
              console.warn('LEA-0001 bootstrap check note:', bootErr);
            }
          }

          if (created) {
            const createdSnap = await getDoc(userRef);
            if (createdSnap.exists()) {
              return createdSnap.data() as UserProfile;
            }
          }
          return resultProfile;
        } catch (error) {
          handleFirestoreError(error, operation, `users/${user.uid}`);
        }
      })();

      syncInFlightRef.current.set(user.uid, task);
      try {
        return await task;
      } finally {
        syncInFlightRef.current.delete(user.uid);
      }
    },
    [claimPendingInvites]
  );

  const refreshMemberships = useCallback(async (): Promise<UserMembership[]> => {
    if (!firebaseUser) return [];
    const snap = await getDocs(collection(db, 'users', firebaseUser.uid, 'memberships'));
    const list = snap.docs
      .map((d) => ({ ...(d.data() as UserMembership), tenantId: d.id }))
      .sort((a, b) => a.companyCode.localeCompare(b.companyCode));
    setMemberships(list);
    return list;
  }, [firebaseUser]);

  // Primary Firebase Auth state observer
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setGlobalProfile(null);
        setMemberships([]);
        setActiveTenantId(null);
        setActiveTenant(null);
        setActiveMember(null);
        autoSelectHandledRef.current = null;
        try {
          sessionStorage.removeItem(ACTIVE_TENANT_STORAGE_KEY);
        } catch {
          // ignore
        }
        setAuthReady(true);
        return;
      }
      try {
        const synced = await syncUserProfile(user, false);
        setGlobalProfile(synced);
      } catch (err) {
        console.error('Failed to sync user profile:', err);
        setAuthError('Gagal memuat profil akun. Pastikan koneksi internet dan izin akses Anda aktif.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [syncUserProfile]);

  // Real-time listener for the signed-in user's company memberships
  useEffect(() => {
    if (!firebaseUser || !globalProfile) {
      setMemberships([]);
      return;
    }

    const unsub = onSnapshot(
      collection(db, 'users', firebaseUser.uid, 'memberships'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as UserMembership), tenantId: d.id }))
          .sort((a, b) => a.companyCode.localeCompare(b.companyCode));
        setMemberships(list);

        const activeOnes = list.filter((m) => m.status === 'ACTIVE');

        // Validate current activeTenantId against memberships
        setActiveTenantId((currentId) => {
          if (currentId && list.some((m) => m.tenantId === currentId)) {
            return currentId;
          }
          // Auto-select if user belongs to exactly 1 company (first time for this session)
          if (autoSelectHandledRef.current !== firebaseUser.uid) {
            autoSelectHandledRef.current = firebaseUser.uid;
            if (activeOnes.length === 1) {
              try {
                sessionStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, activeOnes[0].tenantId);
              } catch {
                // ignore
              }
              return activeOnes[0].tenantId;
            }
          }
          if (currentId && !list.some((m) => m.tenantId === currentId)) {
            try {
              sessionStorage.removeItem(ACTIVE_TENANT_STORAGE_KEY);
            } catch {
              // ignore
            }
            return null;
          }
          return currentId;
        });
      },
      (err) => {
        console.warn('Memberships listener warning:', err);
      }
    );

    return unsub;
  }, [firebaseUser, globalProfile]);

  // Real-time listeners for active tenant metadata + active tenant member record
  useEffect(() => {
    if (!firebaseUser || !activeTenantId) {
      setActiveTenant(null);
      setActiveMember(null);
      setTenantLoading(false);
      return;
    }

    setTenantLoading(true);
    let tenantLoaded = false;
    let memberLoaded = false;

    const markDone = () => {
      if (tenantLoaded && memberLoaded) {
        setTenantLoading(false);
      }
    };

    const unsubTenant = onSnapshot(
      doc(db, 'tenants', activeTenantId),
      (snap) => {
        if (snap.exists()) {
          setActiveTenant({ id: snap.id, ...(snap.data() as Omit<TenantCompany, 'id'>) });
        } else {
          setActiveTenant(null);
        }
        tenantLoaded = true;
        markDone();
      },
      (err) => {
        console.warn('Active tenant listener error:', err);
        setActiveTenant(null);
        tenantLoaded = true;
        markDone();
      }
    );

    const unsubMember = onSnapshot(
      doc(db, 'tenants', activeTenantId, 'members', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setActiveMember(snap.data() as TenantMember);
        } else {
          setActiveMember(null);
        }
        memberLoaded = true;
        markDone();
      },
      (err) => {
        console.warn('Active member listener error:', err);
        setActiveMember(null);
        memberLoaded = true;
        markDone();
      }
    );

    return () => {
      unsubTenant();
      unsubMember();
    };
  }, [firebaseUser, activeTenantId]);

  const isPlatformAdmin = useMemo(() => {
    if (!firebaseUser) return false;
    return Boolean(
      (firebaseUser.emailVerified && isPlatformAdminEmail(firebaseUser.email)) ||
        (globalProfile?.isPlatformAdmin && globalProfile?.status === 'ACTIVE')
    );
  }, [firebaseUser, globalProfile]);

  // Effective profile inside the currently selected company
  const profile: UserProfile | null = useMemo(() => {
    if (!globalProfile) return null;
    if (activeTenantId && activeMember) {
      return {
        ...globalProfile,
        fullName: activeMember.fullName || globalProfile.fullName,
        username: activeMember.username || globalProfile.username,
        role: activeMember.role,
        status: activeMember.status,
        isPlatformAdmin,
      };
    }
    return {
      ...globalProfile,
      isPlatformAdmin,
    };
  }, [globalProfile, activeTenantId, activeMember, isPlatformAdmin]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const synced = await syncUserProfile(cred.user, true);
      setGlobalProfile(synced);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Jendela login Google ditutup sebelum selesai.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popup login diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.');
      }
      throw err;
    }
  }, [syncUserProfile]);

  const signInWithEmail = useCallback(
    async (emailOrUsername: string, password: string) => {
      setAuthError(null);
      const trimmed = emailOrUsername.trim();
      if (!trimmed || !password) {
        setAuthError('Email / username dan password wajib diisi.');
        return;
      }

      const resolvedEmail = resolveCachedUsernameEmail(trimmed);
      if (!resolvedEmail) {
        setAuthError(
          'Username belum tersimpan di komputer ini. Masukkan alamat email lengkap Anda untuk login pertama kali di perangkat ini (contoh: admin@perusahaan.co.id), atau gunakan Masuk dengan Google.'
        );
        return;
      }

      try {
        const cred = await signInWithEmailAndPassword(auth, resolvedEmail, password);
        const synced = await syncUserProfile(cred.user, true);
        setGlobalProfile(synced);
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/operation-not-allowed') {
          setAuthError(
            'Provider login Email/Password belum diaktifkan di Firebase Console. Gunakan "Masuk dengan Akun Google" atau aktifkan Email/Password di Firebase Console → Authentication → Sign-in method.'
          );
        } else if (
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found'
        ) {
          setAuthError('Email/username atau password tidak sesuai. Periksa kembali kredensial Anda.');
        } else {
          setAuthError(err instanceof Error ? err.message : 'Gagal login.');
        }
      }
    },
    [syncUserProfile]
  );

  const registerCompanyWithEmail = useCallback(
    async (
      ownerEmail: string,
      ownerPassword: string,
      input: CompanyRegistrationInput
    ): Promise<RegistrationResult> => {
      setAuthError(null);
      const cleanEmail = ownerEmail.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        throw new Error('Email admin pemilik tidak valid.');
      }
      if (ownerPassword.length < 6) {
        throw new Error('Password minimal 6 karakter.');
      }

      let user: User;
      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, ownerPassword);
        user = cred.user;
        await updateProfile(user, { displayName: input.ownerFullName.trim() }).catch(() => {});
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/operation-not-allowed') {
          throw new Error(
            'Pendaftaran Email/Password belum diaktifkan di Firebase Console. Silakan klik tombol "Daftar Perusahaan dengan Akun Google" di bawah, atau aktifkan Email/Password di Firebase Console → Authentication → Sign-in method.'
          );
        }
        if (code === 'auth/email-already-in-use') {
          throw new Error(
            'Email admin ini sudah terdaftar. Jika ingin mendaftarkan perusahaan tambahan dengan akun yang sama, silakan Login terlebih dahulu lalu pilih "Daftar Perusahaan Baru".'
          );
        }
        throw err;
      }

      const result = await registerNewCompany(user, input);
      const synced = await syncUserProfile(user, true);
      setGlobalProfile(synced);
      selectTenant(result.tenantId);
      return result;
    },
    [selectTenant, syncUserProfile]
  );

  const registerCompanyWithGoogle = useCallback(
    async (input: CompanyRegistrationInput): Promise<RegistrationResult> => {
      setAuthError(null);
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const result = await registerNewCompany(cred.user, input);
      const synced = await syncUserProfile(cred.user, true);
      setGlobalProfile(synced);
      selectTenant(result.tenantId);
      return result;
    },
    [selectTenant, syncUserProfile]
  );

  const registerCompanyForCurrentUser = useCallback(
    async (input: CompanyRegistrationInput): Promise<RegistrationResult> => {
      if (!firebaseUser) {
        throw new Error('Anda belum masuk ke akun. Silakan login terlebih dahulu.');
      }
      setAuthError(null);
      const result = await registerNewCompany(firebaseUser, input);
      await refreshMemberships();
      selectTenant(result.tenantId);
      return result;
    },
    [firebaseUser, refreshMemberships, selectTenant]
  );

  const logout = useCallback(async () => {
    if (profile && profile.status === 'ACTIVE' && activeTenantId) {
      await writeTenantAuthAuditLog(activeTenantId, profile, 'LOGOUT');
    }
    await signOut(auth);
    setGlobalProfile(null);
    setMemberships([]);
    clearActiveTenant();
  }, [activeTenantId, clearActiveTenant, profile]);

  const updateOwnProfile = useCallback(
    async (fullName: string, username: string) => {
      if (!firebaseUser || !profile) return;
      const cleanName = fullName.trim().slice(0, 120);
      const cleanUser = username.trim().slice(0, 60);
      if (cleanName.length < 2 || cleanUser.length < 2) {
        throw new Error('Nama lengkap dan username minimal 2 karakter.');
      }
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          fullName: cleanName,
          username: cleanUser,
          updatedAt: serverTimestamp(),
        });
        if (activeTenantId && activeMember) {
          await updateDoc(doc(db, 'tenants', activeTenantId, 'members', firebaseUser.uid), {
            fullName: cleanName,
            username: cleanUser,
            updatedAt: serverTimestamp(),
          });
        }
        rememberUsernameEmail(cleanUser, profile.email);
        setGlobalProfile((prev) => (prev ? { ...prev, fullName: cleanName, username: cleanUser } : null));
        await writeTenantAuthAuditLog(
          activeTenantId,
          { uid: profile.uid, fullName: cleanName, role: profile.role },
          'EDIT_DATA',
          'Memperbarui profil pengguna sendiri'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    },
    [activeMember, activeTenantId, firebaseUser, profile]
  );

  const changeOwnPassword = useCallback(
    async (newPassword: string) => {
      if (!firebaseUser) throw new Error('Tidak ada sesi login aktif.');
      if (newPassword.length < 6) throw new Error('Password baru minimal 6 karakter.');
      await updatePassword(firebaseUser, newPassword);
    },
    [firebaseUser]
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const canAccessPage = useCallback(
    (page: NavPage) => {
      if (page === 'platform-admin') return isPlatformAdmin;
      if (!profile || profile.status !== 'ACTIVE') return false;
      if (!activeTenant || activeTenant.status === 'SUSPENDED') return false;
      return ROLE_ALLOWED_PAGES[profile.role].includes(page);
    },
    [activeTenant, isPlatformAdmin, profile]
  );

  const hasRole = useCallback(
    (...roles: UserRole[]) => {
      if (!profile || profile.status !== 'ACTIVE') return false;
      return roles.includes(profile.role);
    },
    [profile]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        globalProfile,
        profile,
        memberships,
        activeTenantId,
        activeTenant,
        activeMember,
        isPlatformAdmin,
        authReady,
        tenantLoading,
        authError,
        signInWithGoogle,
        signInWithEmail,
        registerCompanyWithEmail,
        registerCompanyWithGoogle,
        registerCompanyForCurrentUser,
        selectTenant,
        clearActiveTenant,
        refreshMemberships,
        logout,
        updateOwnProfile,
        changeOwnPassword,
        requestPasswordReset,
        canAccessPage,
        hasRole,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
