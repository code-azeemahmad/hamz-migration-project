"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
  bffClient,
  type BffUser,
  type BffSessionMeta,
  type BffError,
  getCsrfToken,
  setCsrfToken,
} from "@/lib/bff-client";

interface AuthContextType {
  user: BffUser | null;
  roles: string[];
  permissions: string[];
  session: BffSessionMeta | null;
  csrfToken: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  pendingMfa: boolean;
  isStaff: boolean;
  hasPermission: (permission: string) => boolean;
  login: (payload: { email: string; password: string }) => Promise<{
    success: boolean;
    mfaRequired?: boolean;
    mfaEnrollmentRequired?: boolean;
    error?: BffError;
  }>;
  verifyMfa: (code: string) => Promise<{ success: boolean; error?: BffError }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  bootstrapCsrf: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const STAFF_ROLES = ["super_admin", "consultant", "operations_staff", "document_manager"];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<BffUser | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [session, setSession] = useState<BffSessionMeta | null>(null);
  const [csrfToken, setLocalCsrfToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [pendingMfa, setPendingMfa] = useState<boolean>(false);

  const refreshUser = useCallback(async () => {
    setIsLoading(true);
    const { data, error } = await bffClient.getMe();
    if (data && !error) {
      setUser(data.user);
      setRoles(data.roles);
      setPermissions(data.permissions);
      setSession(data.session);
      setPendingMfa(false);

      // Auto-bootstrap CSRF if not already in memory (e.g. after browser refresh)
      let currentCsrf = data.csrf_token || getCsrfToken();
      if (!currentCsrf) {
        const bootRes = await bffClient.bootstrapCsrf();
        if (bootRes.data?.csrf_token) {
          currentCsrf = bootRes.data.csrf_token;
        }
      }
      setLocalCsrfToken(currentCsrf || null);
      if (currentCsrf) {
        setCsrfToken(currentCsrf);
      }
    } else {
      setUser(null);
      setRoles([]);
      setPermissions([]);
      setSession(null);
      setLocalCsrfToken(null);
      setCsrfToken(null);
      setPendingMfa(error?.error === "MFA_REQUIRED");
    }
    setIsLoading(false);
  }, []);

  const bootstrapCsrf = useCallback(async (): Promise<string | null> => {
    const res = await bffClient.bootstrapCsrf();
    if (res.data?.csrf_token) {
      setLocalCsrfToken(res.data.csrf_token);
      setCsrfToken(res.data.csrf_token);
      return res.data.csrf_token;
    }
    return null;
  }, []);

  useEffect(() => {
    let mounted = true;
    void bffClient.getMe().then(async ({ data, error }) => {
      if (!mounted) return;
      if (data && !error) {
        setUser(data.user);
        setRoles(data.roles);
        setPermissions(data.permissions);
        setSession(data.session);
        setPendingMfa(false);

        // Auto-bootstrap CSRF if not already in memory (e.g. after browser refresh)
        let currentCsrf = data.csrf_token || getCsrfToken();
        if (!currentCsrf) {
          const bootRes = await bffClient.bootstrapCsrf();
          if (bootRes.data?.csrf_token) {
            currentCsrf = bootRes.data.csrf_token;
          }
        }
        if (mounted) {
          setLocalCsrfToken(currentCsrf || null);
          if (currentCsrf) {
            setCsrfToken(currentCsrf);
          }
        }
      } else {
        setUser(null);
        setRoles([]);
        setPermissions([]);
        setSession(null);
        setLocalCsrfToken(null);
        setCsrfToken(null);
        setPendingMfa(error?.error === "MFA_REQUIRED");
      }
      if (mounted) {
        setIsLoading(false);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const login = async (payload: { email: string; password: string }) => {
    setIsLoading(true);
    const { data, error } = await bffClient.login(payload);
    if (error || !data) {
      setIsLoading(false);
      return { success: false, error: error || undefined };
    }

    if (data.mfa_required) {
      setPendingMfa(true);
      if (data.csrf_token) {
        setLocalCsrfToken(data.csrf_token);
        setCsrfToken(data.csrf_token);
      }
      setIsLoading(false);
      return {
        success: true,
        mfaRequired: true,
        mfaEnrollmentRequired: data.mfa_enrollment_required === true,
      };
    }

    // Fully authenticated session
    setPendingMfa(false);
    await refreshUser();
    return { success: true, mfaRequired: false };
  };

  const verifyMfa = async (code: string) => {
    setIsLoading(true);
    const { data, error } = await bffClient.mfaVerify(code);
    if (error || !data) {
      setIsLoading(false);
      return { success: false, error: error || undefined };
    }

    setPendingMfa(false);
    await refreshUser();
    return { success: true };
  };

  const logout = async () => {
    setIsLoading(true);
    await bffClient.logout();
    setUser(null);
    setRoles([]);
    setPermissions([]);
    setSession(null);
    setLocalCsrfToken(null);
    setPendingMfa(false);
    setIsLoading(false);
  };

  const isStaff = roles.some((r) => STAFF_ROLES.includes(r));

  const hasPermission = (permission: string) => {
    return permissions.includes(permission);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        roles,
        permissions,
        session,
        csrfToken,
        isLoading,
        isAuthenticated: !!user && !!session && session.mfa_verified !== false,
        pendingMfa,
        isStaff,
        hasPermission,
        login,
        verifyMfa,
        logout,
        refreshUser,
        bootstrapCsrf,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

const defaultAuthContext: AuthContextType = {
  user: null,
  roles: [],
  permissions: [],
  session: null,
  csrfToken: null,
  isLoading: false,
  isAuthenticated: false,
  pendingMfa: false,
  isStaff: false,
  hasPermission: () => false,
  login: async () => ({ success: false }),
  verifyMfa: async () => ({ success: false }),
  logout: async () => {},
  refreshUser: async () => {},
  bootstrapCsrf: async () => null,
};

export function useAuth() {
  const context = useContext(AuthContext);
  return context ?? defaultAuthContext;
}
