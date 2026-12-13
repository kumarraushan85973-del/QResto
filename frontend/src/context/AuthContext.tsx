import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { AuthUser, UserRole } from '../types';
import { AuthContext } from './useAuth';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('smartserve_token'));
  const [loading, setLoading] = useState<boolean>(Boolean(localStorage.getItem('smartserve_token')));

  useEffect(() => {
    if (!token) {
      return;
    }
    let active = true;
    api
      .get('/auth/me')
      .then((res) => {
        if (active) setUser(res.data.user);
      })
      .catch(() => {
        if (active) {
          localStorage.removeItem('smartserve_token');
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function login(email: string, password: string, role?: UserRole): Promise<AuthUser> {
    const res = await api.post('/auth/login', { email, password, role });
    localStorage.setItem('smartserve_token', res.data.token);
    setToken(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  }

  async function register(payload: {
    name: string;
    email: string;
    password: string;
    role?: UserRole;
    phone?: string;
    restaurantName?: string;
    restaurantType?: 'RESTAURANT' | 'HOTEL' | 'HOSTEL' | 'CAFETERIA';
  }): Promise<AuthUser> {
    const res = await api.post('/auth/register', payload);
    localStorage.setItem('smartserve_token', res.data.token);
    setToken(res.data.token);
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
    localStorage.setItem('smartserve_token', res.data.token);
    setToken(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  }

  async function logout(): Promise<void> {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore network error on logout
    }
    localStorage.removeItem('smartserve_token');
    setToken(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, activateProperty, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
