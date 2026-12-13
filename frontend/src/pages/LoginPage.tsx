import { Building2, ChefHat, KeyRound, Lock, Mail, Shield, UserCheck, UtensilsCrossed } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { getErrorMessage } from '../lib/api';
import type { UserRole } from '../types';

export function LoginPage({ defaultRole }: { defaultRole?: UserRole }) {
  const { login, register, activateProperty } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect');
  const queryPropertyId = searchParams.get('propertyId') || '';
  const queryCode = searchParams.get('code') || '';

  const [mode, setMode] = useState<'login' | 'activate' | 'register'>(
    queryPropertyId ? 'activate' : 'login'
  );
  const [role, setRole] = useState<UserRole>(defaultRole || 'CHEF');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [propertyId, setPropertyId] = useState(queryPropertyId.toUpperCase());
  const [accessCode, setAccessCode] = useState(queryCode.toUpperCase());
  const [restaurantName, setRestaurantName] = useState('');
  const [restaurantType, setRestaurantType] = useState<'RESTAURANT' | 'HOTEL' | 'HOSTEL' | 'CAFETERIA'>('HOTEL');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const loggedUser = await login(email, password);
        if (redirect) {
          navigate(redirect);
        } else if (loggedUser.role === 'CHEF') {
          navigate('/chef');
        } else if (loggedUser.role === 'ADMIN') {
          navigate('/admin');
        } else {
          navigate('/menu/REST001/TABLE05');
        }
      } else if (mode === 'activate') {
        await activateProperty({
          restaurantId: propertyId.trim().toUpperCase(),
          accessCode: accessCode.trim().toUpperCase(),
          name,
          email,
          password,
        });
        navigate('/admin');
      } else {
        const regRole = role === 'CHEF' ? 'CUSTOMER' : role;
        const created = await register({
          name,
          email,
          password,
          role: regRole,
          restaurantName: regRole === 'ADMIN' ? restaurantName : undefined,
          restaurantType: regRole === 'ADMIN' ? restaurantType : undefined,
        });
        if (created.role === 'ADMIN') {
          navigate('/admin');
        } else {
          navigate('/menu/REST001/TABLE05');
        }
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Authentication failed.'));
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(demoEmail: string, demoPassword: string, demoRole: UserRole) {
    setMode('login');
    setRole(demoRole);
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError('');
  }

  return (
    <div className="flex min-h-[calc(100vh-64px)] items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white p-7 shadow-xl ring-1 ring-slate-200">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-rose-600 text-white shadow-md">
            <UtensilsCrossed className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-900">
            {mode === 'login'
              ? 'Sign in to SmartServe AI'
              : mode === 'activate'
              ? 'Activate Your Hotel / Restaurant ID'
              : 'Create SmartServe Account'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {mode === 'login'
              ? 'Access Developer Console, Hotel Manager Portal, Chef Kitchen, or Customer History'
              : mode === 'activate'
              ? 'Enter the Property ID & Activation Key given by the Developer to manage your own hotel or restaurant'
              : 'Register a brand-new Hotel / Restaurant or Customer account'}
          </p>
        </div>

        {/* Mode tabs */}
        <div className="mt-6 grid grid-cols-3 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('activate');
              setError('');
            }}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              mode === 'activate' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            Claim Hotel ID
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              if (role === 'CHEF') setRole('ADMIN');
              setError('');
            }}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Register
          </button>
        </div>

        {/* Quick Demo Logins */}
        {mode === 'login' && (
          <div className="mt-4 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/80">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              One-Click Demo Credentials
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => fillDemo('chef@smartserve.ai', 'chef123', 'CHEF')}
                className="flex flex-col items-center gap-1 rounded-lg bg-white p-2 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200 hover:bg-amber-50"
              >
                <ChefHat className="h-3.5 w-3.5" />
                Chef
              </button>
              <button
                type="button"
                onClick={() => fillDemo('admin@smartserve.ai', 'admin123', 'ADMIN')}
                className="flex flex-col items-center gap-1 rounded-lg bg-white p-2 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
              >
                <Shield className="h-3.5 w-3.5" />
                Developer
              </button>
              <button
                type="button"
                onClick={() => fillDemo('customer@smartserve.ai', 'customer123', 'CUSTOMER')}
                className="flex flex-col items-center gap-1 rounded-lg bg-white p-2 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50"
              >
                <UserCheck className="h-3.5 w-3.5" />
                Customer
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'activate' && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Hotel / Restaurant ID
                  </label>
                  <div className="relative">
                    <Building2 className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
                    <input
                      required
                      value={propertyId}
                      onChange={(e) => setPropertyId(e.target.value.toUpperCase())}
                      placeholder="e.g. TAJ01"
                      className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 font-mono text-xs font-bold uppercase outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Activation Key
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
                    <input
                      required
                      value={accessCode}
                      onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                      placeholder="KEY-XXXXXX"
                      className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 font-mono text-xs font-bold uppercase outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Manager Full Name
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
                />
              </div>
            </>
          )}

          {mode === 'register' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Account Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRole('ADMIN')}
                    className={`rounded-xl border py-2 text-xs font-bold ${
                      role === 'ADMIN'
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    Hotel / Restaurant Owner
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('CUSTOMER')}
                    className={`rounded-xl border py-2 text-xs font-bold ${
                      role === 'CUSTOMER'
                        ? 'border-orange-600 bg-orange-50 text-orange-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    Customer
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500"
                />
              </div>

              {role === 'ADMIN' && (
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Hotel / Restaurant Name
                    </label>
                    <input
                      required
                      value={restaurantName}
                      onChange={(e) => setRestaurantName(e.target.value)}
                      placeholder="e.g. Grand Spice Kitchen"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Type</label>
                    <select
                      value={restaurantType}
                      onChange={(e) => setRestaurantType(e.target.value as any)}
                      className="w-full rounded-xl border border-slate-200 px-2 py-2.5 text-xs font-semibold outline-none focus:border-orange-500"
                    >
                      <option value="HOTEL">Hotel</option>
                      <option value="RESTAURANT">Restaurant</option>
                      <option value="HOSTEL">Hostel</option>
                      <option value="CAFETERIA">Cafeteria</option>
                    </select>
                  </div>
                </div>
              )}
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="manager@yourhotel.com"
                className="w-full rounded-xl border border-slate-200 py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Password</label>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-200 py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-orange-500"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700 ring-1 ring-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white shadow-md transition hover:bg-slate-800 disabled:opacity-60"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
              ? 'Sign In'
              : mode === 'activate'
              ? 'Activate Hotel ID & Open Dashboard'
              : 'Create Account & Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
