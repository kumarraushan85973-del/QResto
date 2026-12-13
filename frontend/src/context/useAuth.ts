import { createContext, useContext } from 'react';
import type { AuthUser, UserRole } from '../types';

export interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string, role?: UserRole) => Promise<AuthUser>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    role?: UserRole;
    phone?: string;
    restaurantName?: string;
    restaurantType?: 'RESTAURANT' | 'HOTEL' | 'HOSTEL' | 'CAFETERIA';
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
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
