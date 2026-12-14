import {
  BedDouble,
  Building2,
  ChefHat,
  Coffee,
  LayoutDashboard,
  Lock,
  ShieldAlert,
  Utensils,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PropertyOperationsPanel } from '../components/PropertyOperationsPanel';
import { useAuth } from '../context/useAuth';

function PropertyTypeIcon({ type }: { type?: string }) {
  if (type === 'HOTEL') return <Building2 className="h-6 w-6" />;
  if (type === 'HOSTEL') return <BedDouble className="h-6 w-6" />;
  if (type === 'CAFETERIA') return <Coffee className="h-6 w-6" />;
  return <Utensils className="h-6 w-6" />;
}

export function ManagerDashboardPage() {
  const { user, property, loading, developerSetupRequired } = useAuth();
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 4000);
  }

  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        Loading Manager Dashboard...
      </div>
    );
  }

  if (!user || user.role !== 'MANAGER') {
    return (
      <div className="flex min-h-[75vh] items-center justify-center p-4">
        <div className="max-w-md rounded-3xl bg-white p-7 text-center shadow-lg ring-1 ring-slate-200 space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <LayoutDashboard className="h-6 w-6" />
          </div>
          <div>
            <h2 className="font-display text-xl font-extrabold text-slate-900">
              Property Manager Portal
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              {user?.role === 'DEVELOPER'
                ? 'You are signed in as Platform Developer. Use the Developer Control Center to manage all sites or create Manager IDs.'
                : 'Sign in with your Manager Login ID or activate your Property ID + Activation Key to manage your own Hotel, Hostel, or Restaurant site.'}
            </p>
          </div>

          {developerSetupRequired ? (
            <div className="rounded-2xl bg-amber-50 p-3.5 text-xs text-amber-800 ring-1 ring-amber-200">
              Platform setup is not initialized yet. Activate the Developer Console first to provision Manager IDs.
            </div>
          ) : null}

          <div className="flex flex-col gap-2.5 pt-1">
            {user?.role === 'DEVELOPER' ? (
              <Link
                to="/developer"
                className="w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800"
              >
                Open Developer Control Center
              </Link>
            ) : (
              <Link
                to="/manager/login?redirect=/manager"
                className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700"
              >
                Sign In / Activate Property
              </Link>
            )}
            {developerSetupRequired && (
              <Link
                to="/developer/login?redirect=/developer"
                className="w-full rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Initialize Developer Console
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!user.restaurantId) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center p-4">
        <div className="max-w-md rounded-3xl bg-white p-7 text-center shadow-lg ring-1 ring-slate-200 space-y-3">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-500" />
          <h2 className="font-display text-lg font-extrabold text-slate-900">
            No Property Assigned Yet
          </h2>
          <p className="text-sm text-slate-600">
            Hello <strong>{user.name}</strong>, your Manager account is not currently assigned to a hotel, hostel, or restaurant. Please contact your platform administrator to assign your property.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {toast && (
        <div className="fixed right-4 bottom-4 z-50 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Property-Scoped Manager Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-emerald-900 via-teal-900 to-slate-900 p-6 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-white/15 text-emerald-200 ring-1 ring-white/20">
              <PropertyTypeIcon type={property?.type} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-200 ring-1 ring-emerald-400/30">
                  {property?.type || 'PROPERTY'} MANAGER PORTAL
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-slate-100">
                  Manager: {user.name}
                </span>
              </div>
              <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight">
                {property?.name || 'Your Property'}
              </h1>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-emerald-100/80">
                <Lock className="h-3 w-3" />
                Single-Site Workspace · Manage orders, menus, guest requests &amp; your kitchen Chefs
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/chef"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-white ring-1 ring-white/20 hover:bg-white/20 transition"
            >
              <ChefHat className="h-4 w-4 text-amber-300" />
              Open Kitchen View
            </Link>
          </div>
        </div>
      </div>

      {/* Strictly Scoped Operations Workspace */}
      <PropertyOperationsPanel
        restaurantId={user.restaurantId}
        actorRole="MANAGER"
        onToast={showToast}
      />
    </div>
  );
}
