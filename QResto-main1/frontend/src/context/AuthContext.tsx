import React, { useCallback, useEffect, useState } from 'react';
import { api, setMemoryAuthToken } from '../lib/api';
import type { AuthUser, PlatformSettings, PropertySummary, UserRole } from '../types';
import { AuthContext } from './useAuth';

const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  siteBrandName: 'QResto',
  supportBanner: '',
  maintenanceMode: false,
  maintenanceMessage: 'Ordering is temporarily paused for scheduled maintenance.',
  allowCustomerRegistration: true,
  allowPublicDirectory: true,
  razorpayGlobalEnabled: true,
  cashGlobalEnabled: true,
  defaultTaxRate: 5,
  defaultServiceChargeRate: 0,
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [property, setProperty] = useState<PropertySummary | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [developerSetupRequired, setDeveloperSetupRequired] = useState<boolean>(false);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);

  const refreshBootstrap = useCallback(async () => {
    try {
      const [setupRes, configRes] = await Promise.all([
        api.get('/auth/setup-status'),
        api.get('/platform-config'),
      ]);
      setDeveloperSetupRequired(Boolean(setupRes.data?.developerSetupRequired));
      if (configRes.data?.settings) {
        setPlatformSettings(configRes.data.settings);
      }
    } catch {
      // keep defaults if transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.get('/auth/setup-status'), api.get('/platform-config')])
      .then(([setupRes, configRes]) => {
        if (!active) return;
        setDeveloperSetupRequired(Boolean(setupRes.data?.developerSetupRequired));
        if (configRes.data?.settings) {
          setPlatformSettings(configRes.data.settings);
        }
      })
      .catch(() => {
        // keep defaults if transient error
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function syncMe(nextToken: string) {
    setMemoryAuthToken(nextToken);
    setToken(nextToken);
    try {
      const meRes = await api.get('/auth/me');
      setUser(meRes.data.user);
      setProperty(meRes.data.property || null);
    } catch {
      setProperty(null);
    }
  }

  async function login(identifier: string, password: string, role?: UserRole): Promise<AuthUser> {
    const res = await api.post('/auth/login', { identifier, password, role });
    await syncMe(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  }

  async function setupDeveloper(payload: {
    name: string;
    email: string;
    loginId: string;
    password: string;
    initializeDemoStaff?: boolean;
  }): Promise<AuthUser> {
    const res = await api.post('/auth/setup-developer', payload);
    setDeveloperSetupRequired(false);
    await syncMe(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  }

  async function register(payload: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    restaurantId?: string;
  }): Promise<AuthUser> {
    const res = await api.post('/auth/register', { ...payload, role: 'CUSTOMER' });
    await syncMe(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  }

  async function activateProperty(payload: {
    restaurantId: string;
    accessCode: string;
    name: string;
    email: string;
    password: string;
    phone?: string;
  }): Promise<AuthUser> {
    const res = await api.post('/auth/activate-property', payload);
    await syncMe(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  }

  async function logout(): Promise<void> {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore network error on logout
    }
    setMemoryAuthToken(null);
    setToken(null);
    setUser(null);
    setProperty(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        property,
        token,
        loading,
        developerSetupRequired,
        platformSettings,
        login,
        setupDeveloper,
        register,
        activateProperty,
        logout,
        refreshBootstrap,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
