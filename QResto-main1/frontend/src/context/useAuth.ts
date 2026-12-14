import { createContext, useContext } from 'react';
import type { AuthUser, PlatformSettings, PropertySummary, UserRole } from '../types';

export interface AuthContextValue {
  user: AuthUser | null;
  property: PropertySummary | null;
  token: string | null;
  loading: boolean;
  developerSetupRequired: boolean;
  platformSettings: PlatformSettings;
  login: (identifier: string, password: string, role?: UserRole) => Promise<AuthUser>;
  setupDeveloper: (payload: {
    name: string;
    email: string;
    loginId: string;
    password: string;
    initializeDemoStaff?: boolean;
  }) => Promise<AuthUser>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    restaurantId?: string;
  }) => Promise<AuthUser>;
  activateProperty: (payload: {
    restaurantId: string;
    accessCode: string;
    name: string;
    email: string;
    password: string;
    phone?: string;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshBootstrap: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
