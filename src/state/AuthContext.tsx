import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { API_CONFIG, API_ENDPOINTS } from '../config/api';
import type { AuthSession, AuthUser } from '../types/patisserie';

const LEGACY_STORAGE_KEY = 'lusso_pastry_auth_session_v1';

// In-memory token fallback during the active SPA lifecycle only (never written to Web Storage)
let inMemoryAccessToken: string | null = null;

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
  };
}

interface AuthContextValue {
  user: AuthUser | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (input: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<string>;
  updateProfile: (input: { fullName: string; phone: string | null }) => Promise<AuthUser>;
  refreshProfile: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function getStoredAccessToken(): string | null {
  return inMemoryAccessToken;
}

async function authRequest<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string> | undefined) || {}),
  };
  if (inMemoryAccessToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }

  const response = await fetch(`${API_CONFIG.restApiBaseUrl}${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok || !payload.success || payload.data === undefined) {
    throw new Error(
      payload.error?.message || `Authentication request failed (${response.status}).`
    );
  }
  return payload.data;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);

  const setActiveSession = useCallback((nextUser: AuthUser | null, nextToken: string | null) => {
    inMemoryAccessToken = nextToken;
    setAccessToken(nextToken);
    setUser(nextUser);
  }, []);

  const refreshProfile = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const sessionInfo = await authRequest<{ authenticated: boolean; user: AuthUser | null }>(
        API_ENDPOINTS.authSession,
        { method: 'GET' }
      );
      if (sessionInfo.authenticated && sessionInfo.user) {
        setUser(sessionInfo.user);
        return sessionInfo.user;
      }
      setActiveSession(null, null);
      return null;
    } catch {
      setActiveSession(null, null);
      return null;
    } finally {
      setIsInitializing(false);
    }
  }, [setActiveSession]);

  useEffect(() => {
    // Scrub any legacy browser-storage token from earlier builds
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        // Ignore storage restrictions
      }
    }
    void refreshProfile();
    // Run once on mount to validate HttpOnly cookie session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<AuthUser> => {
      const nextSession = await authRequest<AuthSession>(API_ENDPOINTS.authLogin, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setActiveSession(nextSession.user, nextSession.accessToken || null);
      return nextSession.user;
    },
    [setActiveSession]
  );

  const register = useCallback(
    async (input: {
      email: string;
      password: string;
      fullName: string;
      phone?: string;
    }): Promise<AuthUser> => {
      const nextSession = await authRequest<AuthSession>(API_ENDPOINTS.authRegister, {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setActiveSession(nextSession.user, nextSession.accessToken || null);
      return nextSession.user;
    },
    [setActiveSession]
  );

  const logout = useCallback(async () => {
    const token = inMemoryAccessToken;
    setActiveSession(null, null);
    await fetch(`${API_CONFIG.restApiBaseUrl}${API_ENDPOINTS.authLogout}`, {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }).catch(() => undefined);
  }, [setActiveSession]);

  const requestPasswordReset = useCallback(async (email: string): Promise<string> => {
    const result = await authRequest<{ message: string }>(API_ENDPOINTS.authResetPassword, {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    return result.message;
  }, []);

  const updateProfile = useCallback(
    async (input: { fullName: string; phone: string | null }): Promise<AuthUser> => {
      if (!user) {
        throw new Error('You must be signed in to update your profile.');
      }
      const updated = await authRequest<AuthUser>(API_ENDPOINTS.profile, {
        method: 'PUT',
        body: JSON.stringify(input),
      });
      setUser(updated);
      return updated;
    },
    [user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      accessToken,
      isAuthenticated: Boolean(user),
      isInitializing,
      login,
      register,
      logout,
      requestPasswordReset,
      updateProfile,
      refreshProfile,
    }),
    [
      user,
      accessToken,
      isInitializing,
      login,
      register,
      logout,
      requestPasswordReset,
      updateProfile,
      refreshProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
