import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider, testConnection } from '../lib/firebase.ts';
import {
  fetchMeApi,
  getApiErrorMessage,
  loginUserApi,
  logoutUserApi,
  registerUserApi,
  setAuthToken,
  setUnauthorizedHandler,
  startDemoSessionApi,
  syncGoogleUserApi,
  type BackendUser,
} from '../lib/apiClient.ts';
import type { UserProfile, UserRole } from '../types/domain.ts';

function mapBackendUserToProfile(u: BackendUser): UserProfile {
  return {
    uid: u.id,
    email: u.email,
    displayName: u.fullName,
    role: u.role,
    departmentId: u.departmentId,
    departmentName: u.departmentName,
    phone: u.phone,
    title: u.title || undefined,
    active: u.isActive,
    isDemo: u.isDemo,
    authProvider: u.authProvider,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

interface RealSessionBackup {
  profile: UserProfile;
  token: string | null;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  activeRole: UserRole;
  isDemoMode: boolean;
  hasRealBackup: boolean;
  authReady: boolean;
  isPrivileged: boolean;
  isAdmin: boolean;
  error: string | null;
  clearError: () => void;
  loginWithEmail: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  registerAccount: (payload: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    departmentId: string;
    phone?: string;
    acceptTerms: boolean;
  }) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  enterOrSwitchDemoMode: (role: UserRole) => Promise<void>;
  exitDemoMode: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasRole: (roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [realToken, setRealToken] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [realBackup, setRealBackup] = useState<RealSessionBackup | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  // Register global 401 handler for expired/revoked tokens mid-session
  useEffect(() => {
    setUnauthorizedHandler((code) => {
      setAuthToken(null);
      setRealToken(null);
      setProfile(null);
      setIsDemoMode(false);
      setRealBackup(null);
      if (code === 'TOKEN_EXPIRED') {
        setError('Your session has expired. Please sign in again.');
      } else if (code === 'ACCOUNT_DEACTIVATED') {
        setError('Your account has been deactivated. Contact an administrator.');
      }
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // Boot: restore backend HttpOnly cookie session first (browser refresh persistence)
  useEffect(() => {
    let active = true;
    testConnection();

    const boot = async () => {
      try {
        const me = await fetchMeApi();
        if (!active) return;
        setProfile(mapBackendUserToProfile(me.user));
        setIsDemoMode(Boolean(me.isDemoSession));
      } catch {
        if (!active) return;
        setProfile(null);
        setIsDemoMode(false);
      } finally {
        if (active) setAuthReady(true);
      }
    };

    const unsub = onAuthStateChanged(auth, (user) => {
      if (active) setFirebaseUser(user);
    });

    boot();
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const loginWithEmail = async (email: string, password: string, rememberMe: boolean) => {
    setError(null);
    try {
      const resp = await loginUserApi({ email, password, rememberMe });
      setAuthToken(resp.token);
      setRealToken(resp.token);
      setIsDemoMode(false);
      setRealBackup(null);
      setProfile(mapBackendUserToProfile(resp.user));
    } catch (err) {
      const message = getApiErrorMessage(err, 'Invalid email address or password.');
      setError(message);
      throw new Error(message);
    }
  };

  const registerAccount = async (payload: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    departmentId: string;
    phone?: string;
    acceptTerms: boolean;
  }) => {
    setError(null);
    try {
      const resp = await registerUserApi(payload);
      setAuthToken(resp.token);
      setRealToken(resp.token);
      setIsDemoMode(false);
      setRealBackup(null);
      setProfile(mapBackendUserToProfile(resp.user));
    } catch (err) {
      const message = getApiErrorMessage(err, 'Registration failed. Please check your details.');
      setError(message);
      throw new Error(message);
    }
  };

  const signInWithGoogle = async () => {
    setError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();
      const resp = await syncGoogleUserApi(idToken);
      setAuthToken(resp.token);
      setRealToken(resp.token);
      setIsDemoMode(false);
      setRealBackup(null);
      setFirebaseUser(cred.user);
      setProfile(mapBackendUserToProfile(resp.user));
    } catch (err) {
      const message = getApiErrorMessage(err, 'Google sign-in failed.');
      setError(message);
      throw new Error(message);
    }
  };

  const enterOrSwitchDemoMode = async (role: UserRole) => {
    setError(null);
    try {
      // Preserve real authenticated user session so exiting Demo Mode restores it cleanly.
      if (!isDemoMode && profile) {
        setRealBackup({ profile, token: realToken });
      }
      const resp = await startDemoSessionApi(role);
      setAuthToken(resp.token);
      setIsDemoMode(true);
      setProfile(mapBackendUserToProfile(resp.user));
    } catch (err) {
      const message = getApiErrorMessage(err, 'Unable to switch Demo Mode account.');
      setError(message);
      throw new Error(message);
    }
  };

  const exitDemoMode = async () => {
    setError(null);
    if (realBackup) {
      setAuthToken(realBackup.token);
      setProfile(realBackup.profile);
      setIsDemoMode(false);
      setRealBackup(null);
      // Re-verify real session with backend to ensure latest role/status
      try {
        const me = await fetchMeApi();
        setProfile(mapBackendUserToProfile(me.user));
        setIsDemoMode(Boolean(me.isDemoSession));
      } catch {
        setAuthToken(null);
        setProfile(null);
      }
    } else {
      await logoutUserApi().catch(() => {});
      setAuthToken(null);
      setProfile(null);
      setIsDemoMode(false);
    }
  };

  const logout = async () => {
    try {
      await logoutUserApi();
    } catch {
      // ignore network error on sign-out
    }
    if (firebaseUser) {
      await signOut(auth).catch(() => {});
    }
    setAuthToken(null);
    setRealToken(null);
    setRealBackup(null);
    setIsDemoMode(false);
    setProfile(null);
    setFirebaseUser(null);
    setError(null);
  };

  const refreshProfile = useCallback(async () => {
    try {
      const me = await fetchMeApi();
      setProfile(mapBackendUserToProfile(me.user));
      setIsDemoMode(Boolean(me.isDemoSession));
    } catch {
      // handled by unauthorized interceptor if session invalidated
    }
  }, []);

  const activeRole: UserRole = profile?.role || 'employee';

  const hasRole = useCallback(
    (roles: UserRole[]) => Boolean(profile && roles.includes(profile.role)),
    [profile]
  );

  const isPrivileged = Boolean(
    profile && ['administrator', 'director', 'finance_manager', 'procurement_officer', 'department_manager'].includes(profile.role)
  );
  const isAdmin = profile?.role === 'administrator';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        activeRole,
        isDemoMode,
        hasRealBackup: Boolean(realBackup),
        authReady,
        isPrivileged,
        isAdmin,
        error,
        clearError,
        loginWithEmail,
        registerAccount,
        signInWithGoogle,
        enterOrSwitchDemoMode,
        exitDemoMode,
        logout,
        refreshProfile,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
