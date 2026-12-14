import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Layers,
  Link2,
  Lock,
  Plus,
  Power,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Store,
  Terminal,
  Trash2,
  UserPlus,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { PasswordInput } from '../components/PasswordInput';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PropertyOperationsPanel } from '../components/PropertyOperationsPanel';
import { useAuth } from '../context/useAuth';
import { api, getErrorMessage } from '../lib/api';
import type {
  DeveloperOverviewResponse,
  ManagerAccount,
  PlatformSettings,
  QrNetworkInfo,
  Restaurant,
} from '../types';

interface GlobalUserRow {
  userId: string;
  loginId?: string | null;
  name: string;
  email: string;
  role: 'DEVELOPER' | 'MANAGER' | 'CHEF' | 'CUSTOMER';
  restaurantId: string | null;
  restaurantName?: string | null;
  restaurantType?: string | null;
  phone: string;
  isActive: boolean;
  approvalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export function DeveloperDashboardPage() {
  const { user, loading, refreshBootstrap } = useAuth();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'platform' | 'managers' | 'properties' | 'inspector' | 'staff'>(
    'platform'
  );
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [toast, setToast] = useState<string | null>(null);

  // Create Manager ID form
  const [mgrMode, setMgrMode] = useState<'existing' | 'new'>('existing');
  const [mgrName, setMgrName] = useState('');
  const [mgrEmail, setMgrEmail] = useState('');
  const [mgrLoginId, setMgrLoginId] = useState('');
  const [mgrPassword, setMgrPassword] = useState('');
  const [mgrPhone, setMgrPhone] = useState('');
  const [mgrPropertyId, setMgrPropertyId] = useState('');
  const [newPropName, setNewPropName] = useState('');
  const [newPropType, setNewPropType] = useState<'HOTEL' | 'HOSTEL' | 'RESTAURANT' | 'CAFETERIA'>(
    'HOTEL'
  );
  const [newPropId, setNewPropId] = useState('');
  const [newPropAddress, setNewPropAddress] = useState('');
  const [issuedCreds, setIssuedCreds] = useState<{
    loginId: string;
    email: string;
    password: string;
    propertyName: string;
    propertyType: string;
  } | null>(null);

  // Manager table inline edit
  const [showMgrCredPassword, setShowMgrCredPassword] = useState(false);
  const [showResetMgrPassword, setShowResetMgrPassword] = useState(false);
  const [resetPwdUserId, setResetPwdUserId] = useState<string | null>(null);
  const [resetPwdValue, setResetPwdValue] = useState('');
  const [confirmDeleteMgrId, setConfirmDeleteMgrId] = useState<string | null>(null);

  // Create standalone property form (with optional Activation Key / direct Manager Login + initial QRs)
  const [propName, setPropName] = useState('');
  const [propType, setPropType] = useState<'HOTEL' | 'HOSTEL' | 'RESTAURANT' | 'CAFETERIA'>(
    'HOTEL'
  );
  const [propCode, setPropCode] = useState('');
  const [propAddress, setPropAddress] = useState('');
  const [propPhone, setPropPhone] = useState('');
  const [propUpiId, setPropUpiId] = useState('');
  const [propTablesCount, setPropTablesCount] = useState(4);
  const [propRoomsCount, setPropRoomsCount] = useState(0);
  const [propDirectManager, setPropDirectManager] = useState(false);
  const [propMgrName, setPropMgrName] = useState('');
  const [propMgrLoginId, setPropMgrLoginId] = useState('');
  const [propMgrEmail, setPropMgrEmail] = useState('');
  const [propMgrPassword, setPropMgrPassword] = useState('');
  const [issuedActivationKey, setIssuedActivationKey] = useState<{
    restaurantId: string;
    name: string;
    accessCode: string;
    qrCount: number;
  } | null>(null);
  const [confirmDeletePropId, setConfirmDeletePropId] = useState<string | null>(null);

  // Staff directory filter
  const [staffRoleFilter, setStaffRoleFilter] = useState<
    'ALL' | 'MANAGER' | 'CHEF' | 'CUSTOMER' | 'DEVELOPER'
  >('ALL');
  const [staffSiteFilter, setStaffSiteFilter] = useState<string>('ALL');

  // Platform settings form
  const [platFormDraft, setPlatForm] = useState<PlatformSettings | null>(null);
  const [savingPlat, setSavingPlat] = useState(false);

  // Global QR Public Network / Tunnel controls
  const [customUrlDraft, setCustomPublicUrl] = useState<string | null>(null);
  const [tunnelBusy, setTunnelBusy] = useState(false);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 4000);
  }

  const isDev = user?.role === 'DEVELOPER';

  const { data: overview, isLoading: overviewLoading } = useQuery<DeveloperOverviewResponse>({
    queryKey: ['dev-overview'],
    enabled: isDev,
    queryFn: async () => {
      const res = await api.get('/developer/overview');
      return res.data;
    },
  });

  const { data: managers = [] } = useQuery<ManagerAccount[]>({
    queryKey: ['dev-managers'],
    enabled: isDev,
    queryFn: async () => {
      const res = await api.get('/developer/managers');
      return res.data.managers;
    },
  });

  const { data: allRestaurants = [] } = useQuery<Restaurant[]>({
    queryKey: ['dev-restaurants'],
    enabled: isDev,
    queryFn: async () => {
      const res = await api.get('/restaurants?mine=true');
      return res.data.restaurants;
    },
  });

  const { data: allUsers = [] } = useQuery<GlobalUserRow[]>({
    queryKey: ['dev-users'],
    enabled: isDev,
    queryFn: async () => {
      const res = await api.get('/auth/users');
      return res.data.users;
    },
  });

  const { data: networkInfo, refetch: refetchNetworkInfo } = useQuery<QrNetworkInfo>({
    queryKey: ['dev-qr-network-info'],
    enabled: isDev,
    queryFn: async () => {
      const res = await api.get('/qr/network-info');
      return res.data;
    },
  });

  const properties = overview?.properties || [];
  const platForm = platFormDraft ?? overview?.platformSettings ?? null;
  const customPublicUrl = customUrlDraft ?? networkInfo?.savedPublicBaseUrl ?? '';
  const effectiveSelectedSiteId =
    selectedSiteId || properties[0]?.restaurantId || allRestaurants[0]?.restaurantId || '';
  const effectiveMgrPropertyId = mgrPropertyId || allRestaurants[0]?.restaurantId || '';

  function refreshDeveloperData() {
    queryClient.invalidateQueries({ queryKey: ['dev-overview'] });
    queryClient.invalidateQueries({ queryKey: ['dev-managers'] });
    queryClient.invalidateQueries({ queryKey: ['dev-restaurants'] });
    queryClient.invalidateQueries({ queryKey: ['dev-users'] });
    refetchNetworkInfo();
    refreshBootstrap();
  }

  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        Verifying Developer Control Center access...
      </div>
    );
  }

  if (!isDev) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center p-4">
        <div className="max-w-md rounded-3xl bg-white p-7 text-center shadow-lg ring-1 ring-slate-200 space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-indigo-300">
            <Terminal className="h-6 w-6" />
          </div>
          <div>
            <h2 className="font-display text-xl font-extrabold text-slate-900">
              Developer Control Center
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Full platform-wide access requires the Platform Developer ID. Managers have a separate property-only dashboard at <code>/manager</code>.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Link
              to="/developer/login?redirect=/developer"
              className="w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800"
            >
              Sign In as Developer
            </Link>
            {user?.role === 'MANAGER' && (
              <Link
                to="/manager"
                className="w-full rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Go to Your Manager Dashboard
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  async function handleSavePlatformSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!platForm) return;
    setSavingPlat(true);
    try {
      const res = await api.put('/developer/platform-settings', platForm);
      setPlatForm(res.data.settings);
      refreshDeveloperData();
      showToast('Platform-wide site controls updated!');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save platform controls.'));
    } finally {
      setSavingPlat(false);
    }
  }

  async function handleTogglePropertyAxis(
    restaurantId: string,
    patch: { platformActive?: boolean; isOpen?: boolean }
  ) {
    try {
      await api.patch(`/developer/restaurants/${restaurantId}/status`, patch);
      refreshDeveloperData();
      showToast(`Updated property ${restaurantId} status.`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to update property status.'));
    }
  }

  async function handleStartTunnel() {
    setTunnelBusy(true);
    try {
      await api.post('/qr/tunnel/start');
      await refetchNetworkInfo();
      showToast('Public Cloudflare QR tunnel started!');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to start public tunnel.'));
    } finally {
      setTunnelBusy(false);
    }
  }

  async function handleStopTunnel() {
    setTunnelBusy(true);
    try {
      await api.post('/qr/tunnel/stop');
      await refetchNetworkInfo();
      showToast('Public tunnel stopped.');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to stop tunnel.'));
    } finally {
      setTunnelBusy(false);
    }
  }

  async function handleSaveCustomPublicUrl(e: React.FormEvent) {
    e.preventDefault();
    setTunnelBusy(true);
    try {
      await api.put('/qr/public-base-url', { baseUrl: customPublicUrl.trim() });
      await refetchNetworkInfo();
      showToast(customPublicUrl.trim() ? 'Saved custom public QR base URL!' : 'Cleared custom URL.');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save custom public URL.'));
    } finally {
      setTunnelBusy(false);
    }
  }

  async function handleCreateManager(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload: Record<string, unknown> = {
        name: mgrName.trim(),
        email: mgrEmail.trim(),
        loginId: mgrLoginId.trim() || undefined,
        password: mgrPassword,
        phone: mgrPhone.trim(),
      };
      if (mgrMode === 'new') {
        payload.newProperty = {
          restaurantId: newPropId.trim() || undefined,
          name: newPropName.trim(),
          type: newPropType,
          address: newPropAddress.trim(),
        };
      } else {
        payload.restaurantId = effectiveMgrPropertyId;
      }

      const res = await api.post('/developer/managers', payload);
      const created = res.data.manager;
      setIssuedCreds({
        loginId: created.loginId,
        email: created.email,
        password: mgrPassword,
        propertyName: created.propertyName || created.restaurantId,
        propertyType: created.propertyType || 'PROPERTY',
      });
      setMgrName('');
      setMgrEmail('');
      setMgrLoginId('');
      setMgrPassword('');
      setMgrPhone('');
      setNewPropName('');
      setNewPropId('');
      setNewPropAddress('');
      refreshDeveloperData();
      showToast(`Created Manager ID ${created.loginId} for ${created.propertyName}!`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to provision Manager ID.'));
    }
  }

  async function handleReassignManager(userId: string, restaurantId: string) {
    try {
      await api.patch(`/developer/managers/${userId}`, { restaurantId });
      refreshDeveloperData();
      showToast(`Manager reassigned to ${restaurantId}.`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to reassign manager.'));
    }
  }

  async function handleToggleManagerActive(m: ManagerAccount) {
    try {
      await api.patch(`/developer/managers/${m.userId}`, { isActive: !m.isActive });
      refreshDeveloperData();
      showToast(`Manager ${m.loginId || m.name} ${!m.isActive ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to update manager status.'));
    }
  }

  async function handleResetManagerPassword(userId: string) {
    if (resetPwdValue.trim().length < 6) {
      showToast('New password must be at least 6 characters.');
      return;
    }
    try {
      await api.patch(`/developer/managers/${userId}`, { newPassword: resetPwdValue });
      setResetPwdUserId(null);
      setResetPwdValue('');
      showToast('Manager password updated!');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to reset password.'));
    }
  }

  async function handleDeleteManager(userId: string) {
    try {
      await api.delete(`/developer/managers/${userId}`);
      setConfirmDeleteMgrId(null);
      refreshDeveloperData();
      showToast('Manager ID deleted.');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete manager.'));
    }
  }

  async function handleCreateProperty(e: React.FormEvent) {
    e.preventDefault();
    try {
      const payload: Record<string, unknown> = {
        restaurantId: propCode.trim() || undefined,
        name: propName.trim(),
        type: propType,
        address: propAddress.trim(),
        phone: propPhone.trim(),
        upiId: propUpiId.trim(),
        tablesCount: Number(propTablesCount) || 0,
        roomsCount: Number(propRoomsCount) || 0,
      };
      if (propDirectManager && propMgrEmail.trim() && propMgrPassword) {
        payload.managerName = propMgrName.trim() || `${propName.trim()} Manager`;
        payload.managerLoginId = propMgrLoginId.trim() || undefined;
        payload.managerEmail = propMgrEmail.trim();
        payload.managerPassword = propMgrPassword;
      }

      const res = await api.post('/developer/restaurants', payload);
      const createdId = res.data.restaurant.restaurantId;

      if (res.data.accessCode) {
        setIssuedActivationKey({
          restaurantId: createdId,
          name: res.data.restaurant.name,
          accessCode: res.data.accessCode,
          qrCount: res.data.qrCount || 0,
        });
      } else {
        setIssuedActivationKey(null);
      }

      if (res.data.manager) {
        setIssuedCreds({
          loginId: res.data.manager.loginId,
          email: res.data.manager.email,
          password: propMgrPassword,
          propertyName: res.data.restaurant.name,
          propertyType: propType,
        });
      }

      setPropName('');
      setPropCode('');
      setPropAddress('');
      setPropPhone('');
      setPropUpiId('');
      setPropMgrName('');
      setPropMgrLoginId('');
      setPropMgrEmail('');
      setPropMgrPassword('');
      setSelectedSiteId(createdId);
      setMgrPropertyId(createdId);
      refreshDeveloperData();
      showToast(
        `Created ${propType} site "${res.data.restaurant.name}" (${createdId}) with ${res.data.qrCount || 0} QR codes!`
      );
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to create property.'));
    }
  }

  async function handleRegenerateKey(restaurantId: string) {
    try {
      const res = await api.post(`/developer/restaurants/${restaurantId}/regenerate-code`);
      refreshDeveloperData();
      navigator.clipboard?.writeText(res.data.accessCode);
      showToast(`New Activation Key for ${restaurantId}: ${res.data.accessCode} (copied!)`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to regenerate key.'));
    }
  }

  async function handleDeleteProperty(restaurantId: string) {
    try {
      await api.delete(`/developer/restaurants/${restaurantId}`);
      setConfirmDeletePropId(null);
      if (selectedSiteId === restaurantId) {
        setSelectedSiteId('');
      }
      refreshDeveloperData();
      showToast(`Deleted property ${restaurantId}.`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete property.'));
    }
  }

  async function handleToggleAnyUser(u: GlobalUserRow) {
    try {
      await api.patch(`/auth/users/${u.userId}/status`, { isActive: !u.isActive });
      refreshDeveloperData();
      showToast(`${u.name} ${!u.isActive ? 'activated' : 'disabled'}.`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to update user.'));
    }
  }

  const filteredStaff = allUsers.filter((u) => {
    const roleMatch = staffRoleFilter === 'ALL' || u.role === staffRoleFilter;
    const siteMatch = staffSiteFilter === 'ALL' || u.restaurantId === staffSiteFilter;
    return roleMatch && siteMatch;
  });

  const devTabs = [
    { id: 'platform' as const, label: 'All-Site Axes & Control', icon: Globe },
    { id: 'managers' as const, label: `Manager IDs (${managers.length})`, icon: KeyRound },
    { id: 'properties' as const, label: `Properties (${properties.length})`, icon: Building2 },
    { id: 'inspector' as const, label: 'Site Operations Inspector', icon: Layers },
    { id: 'staff' as const, label: `All Accounts (${allUsers.length})`, icon: Users },
  ];

  const sum = overview?.summary;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {toast && (
        <div className="fixed right-4 bottom-4 z-50 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Developer Command Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 p-6 text-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/30">
              <Terminal className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-indigo-500/25 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-indigo-200 ring-1 ring-indigo-400/40">
                  DEVELOPER ROOT CONTROL • ALL AXES
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-200">
                  {user.loginId || user.email}
                </span>
              </div>
              <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight">
                Developer Control Center
              </h1>
              <p className="mt-0.5 text-xs text-slate-300">
                Full control across all Hotels, Hostels, Restaurants & Cafeterias • Provision Manager IDs, Activation Keys, QR Tunnels & govern every site axis
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTab('managers')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-400 transition"
            >
              <UserPlus className="h-4 w-4" />
              Create Manager ID
            </button>
            <button
              type="button"
              onClick={refreshDeveloperData}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white ring-1 ring-white/20 hover:bg-white/20 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync All
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {devTabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: GLOBAL SITE AXES & PLATFORM CONTROL */}
      {tab === 'platform' && (
        <div className="space-y-6">
          {overviewLoading ? (
            <div className="rounded-2xl bg-white p-10 text-center text-sm text-slate-500 ring-1 ring-slate-200">
              Loading platform telemetry...
            </div>
          ) : (
            <>
              {/* Global KPIs */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Total Properties</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                    {sum?.totalProperties || 0}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {sum?.typeBreakdown?.HOTEL || 0} Hotel · {sum?.typeBreakdown?.HOSTEL || 0} Hostel ·{' '}
                    {sum?.typeBreakdown?.RESTAURANT || 0} Rest
                  </p>
                </div>
                <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Manager IDs</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-indigo-700">
                    {sum?.managers.active || 0}{' '}
                    <span className="text-sm font-semibold text-slate-400">
                      / {sum?.managers.total || 0}
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {sum?.claimedProperties || 0} claimed sites
                  </p>
                </div>
                <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Platform Orders</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                    {sum?.totalOrders || 0}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {sum?.chefs.active || 0} active chefs · {sum?.customers.total || 0} guests
                  </p>
                </div>
                <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Platform Revenue</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-emerald-700">
                    ₹{(sum?.totalRevenue || 0).toFixed(2)}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Paid: ₹{(sum?.paidRevenue || 0).toFixed(2)}
                  </p>
                </div>
                <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Today Revenue</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-orange-600">
                    ₹{(sum?.todayRevenue || 0).toFixed(2)}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">Across all live sites</p>
                </div>
              </div>

              {/* Property Axis Matrix + Global Site Switches */}
              <div className="grid gap-6 lg:grid-cols-3">
                <div className="lg:col-span-2 space-y-5">
                  <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
                    <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                      <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                        <Activity className="h-4 w-4 text-indigo-600" />
                        Live Multi-Property Axis Control
                      </h3>
                      <span className="text-[11px] font-semibold text-slate-500">
                        Control every Hotel, Hostel & Restaurant site directly
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 font-bold uppercase text-slate-500">
                          <tr>
                            <th className="px-4 py-3">Property</th>
                            <th className="px-4 py-3">Manager / Key</th>
                            <th className="px-4 py-3">Site Access</th>
                            <th className="px-4 py-3">Orders / Rev</th>
                            <th className="px-4 py-3">Staff</th>
                            <th className="px-4 py-3 text-right">Control</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {properties.map((p) => (
                            <tr key={p.restaurantId}>
                              <td className="px-4 py-3">
                                <p className="font-bold text-slate-900">{p.name}</p>
                                <p className="font-mono text-[10px] text-slate-500">
                                  [{p.type}] {p.restaurantId}
                                </p>
                              </td>
                              <td className="px-4 py-3">
                                {p.manager ? (
                                  <div>
                                    <p className="font-semibold text-slate-800">{p.manager.name}</p>
                                    <p className="font-mono text-[10px] text-indigo-700">
                                      {p.manager.loginId || p.manager.email}
                                    </p>
                                  </div>
                                ) : p.managerAccessCode ? (
                                  <span className="rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800 ring-1 ring-amber-200">
                                    Key: {p.managerAccessCode}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">Unassigned</span>
                                )}
                              </td>
                              <td className="px-4 py-3 space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleTogglePropertyAxis(p.restaurantId, {
                                      platformActive: !p.platformActive,
                                    })
                                  }
                                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                    p.platformActive
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-rose-100 text-rose-700'
                                  }`}
                                >
                                  {p.platformActive ? 'Site Active' : 'Suspended'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleTogglePropertyAxis(p.restaurantId, {
                                      isOpen: !p.isOpen,
                                    })
                                  }
                                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                    p.isOpen
                                      ? 'bg-indigo-100 text-indigo-700'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {p.isOpen ? 'Open' : 'Closed'}
                                </button>
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-bold text-slate-900">₹{p.revenue.toFixed(0)}</p>
                                <p className="text-[10px] text-slate-500">
                                  {p.orderCount} orders · {p.qrCount} QRs
                                </p>
                              </td>
                              <td className="px-4 py-3 text-[11px] text-slate-600">
                                {p.activeManagers} Mgr · {p.activeChefs} Chef
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedSiteId(p.restaurantId);
                                    setTab('inspector');
                                  }}
                                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                                >
                                  Inspect & Control
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Cross-Property Revenue Comparison */}
                  <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Revenue Comparison Across Properties
                    </h3>
                    <div className="mt-4 h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={properties}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="restaurantId" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar
                            dataKey="revenue"
                            fill="#4f46e5"
                            radius={[6, 6, 0, 0]}
                            name="Revenue (₹)"
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Global Platform Axes Control + Global QR Public Network */}
                <div className="space-y-5">
                  {platForm && (
                    <form
                      onSubmit={handleSavePlatformSettings}
                      className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 space-y-3.5 text-xs"
                    >
                      <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                        <Settings2 className="h-4 w-4 text-indigo-600" />
                        Global Site Axes Control
                      </h3>
                      <div>
                        <label className="mb-1 block font-bold text-slate-700">
                          Platform Brand Title
                        </label>
                        <input
                          value={platForm.siteBrandName}
                          onChange={(e) =>
                            setPlatForm({ ...platForm, siteBrandName: e.target.value })
                          }
                          className="w-full rounded-xl border border-slate-200 px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-bold text-slate-700">
                          Site-Wide Announcement Banner
                        </label>
                        <input
                          value={platForm.supportBanner}
                          onChange={(e) =>
                            setPlatForm({ ...platForm, supportBanner: e.target.value })
                          }
                          placeholder="Optional announcement across public pages"
                          className="w-full rounded-xl border border-slate-200 px-3 py-2"
                        />
                      </div>

                      <div className="space-y-2 pt-1">
                        <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 font-bold text-slate-800 cursor-pointer">
                          <span>Maintenance Mode (Pause Guest Orders)</span>
                          <input
                            type="checkbox"
                            checked={platForm.maintenanceMode}
                            onChange={(e) =>
                              setPlatForm({ ...platForm, maintenanceMode: e.target.checked })
                            }
                          />
                        </label>
                        {platForm.maintenanceMode && (
                          <input
                            value={platForm.maintenanceMessage}
                            onChange={(e) =>
                              setPlatForm({ ...platForm, maintenanceMessage: e.target.value })
                            }
                            placeholder="Maintenance notice..."
                            className="w-full rounded-xl border border-amber-300 bg-amber-50 px-3 py-2"
                          />
                        )}
                        <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 font-bold text-slate-800 cursor-pointer">
                          <span>Public Property Directory on Home</span>
                          <input
                            type="checkbox"
                            checked={platForm.allowPublicDirectory}
                            onChange={(e) =>
                              setPlatForm({ ...platForm, allowPublicDirectory: e.target.checked })
                            }
                          />
                        </label>
                        <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 font-bold text-slate-800 cursor-pointer">
                          <span>Allow Customer Self-Registration</span>
                          <input
                            type="checkbox"
                            checked={platForm.allowCustomerRegistration}
                            onChange={(e) =>
                              setPlatForm({
                                ...platForm,
                                allowCustomerRegistration: e.target.checked,
                              })
                            }
                          />
                        </label>
                        <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 font-bold text-slate-800 cursor-pointer">
                          <span>Global Razorpay Online Master Switch</span>
                          <input
                            type="checkbox"
                            checked={platForm.razorpayGlobalEnabled}
                            onChange={(e) =>
                              setPlatForm({ ...platForm, razorpayGlobalEnabled: e.target.checked })
                            }
                          />
                        </label>
                        <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 font-bold text-slate-800 cursor-pointer">
                          <span>Global Cash / Desk Pay Master Switch</span>
                          <input
                            type="checkbox"
                            checked={platForm.cashGlobalEnabled}
                            onChange={(e) =>
                              setPlatForm({ ...platForm, cashGlobalEnabled: e.target.checked })
                            }
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block font-bold text-slate-700">Default Tax %</label>
                          <input
                            type="number"
                            min="0"
                            max="40"
                            step="0.5"
                            value={platForm.defaultTaxRate}
                            onChange={(e) =>
                              setPlatForm({
                                ...platForm,
                                defaultTaxRate: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full rounded-xl border border-slate-200 px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block font-bold text-slate-700">
                            Default Svc %
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="40"
                            step="0.5"
                            value={platForm.defaultServiceChargeRate}
                            onChange={(e) =>
                              setPlatForm({
                                ...platForm,
                                defaultServiceChargeRate: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full rounded-xl border border-slate-200 px-3 py-2"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={savingPlat}
                        className="w-full rounded-xl bg-indigo-600 py-2.5 font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
                      >
                        {savingPlat ? 'Saving...' : 'Apply Global Site Controls'}
                      </button>
                    </form>
                  )}

                  {/* Global QR Public Tunnel & Base URL Controls */}
                  {networkInfo && (
                    <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 space-y-3 text-xs">
                      <div className="flex items-center justify-between">
                        <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                          <Wifi className="h-4 w-4 text-emerald-600" />
                          Global QR Network & Tunnel
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            networkInfo.isPublicInternetReachable
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {networkInfo.isPublicInternetReachable ? 'Public Ready' : 'LAN / Local'}
                        </span>
                      </div>

                      <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                        <p className="text-[10px] font-bold uppercase text-slate-500">
                          Active QR Base URL
                        </p>
                        <p className="mt-0.5 break-all font-mono text-[11px] font-bold text-slate-900">
                          {networkInfo.recommendedBaseUrl}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {networkInfo.tunnel?.status === 'active' ? (
                          <button
                            type="button"
                            disabled={tunnelBusy}
                            onClick={handleStopTunnel}
                            className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                          >
                            <Power className="h-3.5 w-3.5" /> Stop Tunnel
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={tunnelBusy}
                            onClick={handleStartTunnel}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <Globe className="h-3.5 w-3.5" />
                            {tunnelBusy ? 'Starting...' : 'Start Cloudflare Tunnel'}
                          </button>
                        )}
                      </div>

                      <form onSubmit={handleSaveCustomPublicUrl} className="space-y-2 pt-1">
                        <label className="flex items-center gap-1 font-bold text-slate-700">
                          <Link2 className="h-3.5 w-3.5 text-indigo-600" />
                          Custom Public Domain (optional)
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            value={customPublicUrl}
                            onChange={(e) => setCustomPublicUrl(e.target.value)}
                            placeholder="https://order.yourdomain.com"
                            className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5"
                          />
                          <button
                            type="submit"
                            disabled={tunnelBusy}
                            className="rounded-xl bg-slate-900 px-3 py-1.5 font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            Save
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: MANAGER ID PROVISIONING */}
      {tab === 'managers' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4">
            <form
              onSubmit={handleCreateManager}
              className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 space-y-3.5 text-xs"
            >
              <div>
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                  <KeyRound className="h-4 w-4 text-indigo-600" /> Create Manager Login ID
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  Issue a Manager ID for a Hotel, Hostel, Restaurant, or Cafeteria. That Manager will control ONLY their assigned site.
                </p>
              </div>

              <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setMgrMode('existing')}
                  className={`rounded-lg py-1.5 font-bold transition ${
                    mgrMode === 'existing' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Existing Site
                </button>
                <button
                  type="button"
                  onClick={() => setMgrMode('new')}
                  className={`rounded-lg py-1.5 font-bold transition ${
                    mgrMode === 'new' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  + New Property
                </button>
              </div>

              {mgrMode === 'existing' ? (
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Assigned Property</label>
                  <select
                    required
                    value={effectiveMgrPropertyId}
                    onChange={(e) => setMgrPropertyId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
                  >
                    {allRestaurants.map((r) => (
                      <option key={r.restaurantId} value={r.restaurantId}>
                        [{r.type}] {r.name} ({r.restaurantId})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-2.5 rounded-xl bg-indigo-50/70 p-3 ring-1 ring-indigo-200">
                  <p className="font-bold text-indigo-900">New Hotel / Hostel / Restaurant Site</p>
                  <input
                    required
                    value={newPropName}
                    onChange={(e) => setNewPropName(e.target.value)}
                    placeholder="Property Name (e.g. Emerald Bay Hotel)"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={newPropType}
                      onChange={(e) => setNewPropType(e.target.value as any)}
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-bold"
                    >
                      <option value="HOTEL">Hotel</option>
                      <option value="HOSTEL">Hostel</option>
                      <option value="RESTAURANT">Restaurant</option>
                      <option value="CAFETERIA">Cafeteria</option>
                    </select>
                    <input
                      value={newPropId}
                      onChange={(e) => setNewPropId(e.target.value.toUpperCase())}
                      placeholder="Site ID (opt)"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono uppercase"
                    />
                  </div>
                  <input
                    value={newPropAddress}
                    onChange={(e) => setNewPropAddress(e.target.value)}
                    placeholder="City / Address"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block font-bold text-slate-700">Manager Full Name</label>
                <input
                  required
                  value={mgrName}
                  onChange={(e) => setMgrName(e.target.value)}
                  placeholder="e.g. Arjun Verma"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Manager Login ID</label>
                  <input
                    value={mgrLoginId}
                    onChange={(e) => setMgrLoginId(e.target.value.toUpperCase())}
                    placeholder="e.g. MGR-HOTEL02"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Phone</label>
                  <input
                    value={mgrPhone}
                    onChange={(e) => setMgrPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Manager Email</label>
                <input
                  type="email"
                  required
                  value={mgrEmail}
                  onChange={(e) => setMgrEmail(e.target.value)}
                  placeholder="manager@hotelname.com"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>

              <PasswordInput
                label="Initial Password (min 6 chars)"
                required
                minLength={6}
                showStrengthMeter
                generatorPrefix="Mgr"
                onGenerateSuggested={(suggested) => setMgrPassword(suggested)}
                value={mgrPassword}
                onChange={(e) => setMgrPassword(e.target.value)}
                placeholder="Enter or suggest password"
              />

              <button
                type="submit"
                className="w-full rounded-xl bg-indigo-600 py-2.5 font-bold text-white hover:bg-indigo-700"
              >
                Create Manager ID & Bind Site
              </button>
            </form>

            {issuedCreds && (
              <div className="rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                    <KeyRound className="h-4 w-4 text-emerald-700" />
                    Credentials Review: {issuedCreds.propertyName}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowMgrCredPassword(!showMgrCredPassword)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-300 hover:bg-emerald-100"
                    >
                      {showMgrCredPassword ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      {showMgrCredPassword ? 'Hide' : 'Review'}
                    </button>
                    <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        `Property: ${issuedCreds.propertyName} (${issuedCreds.propertyType})\nManager Login ID: ${issuedCreds.loginId}\nEmail: ${issuedCreds.email}\nPassword: ${issuedCreds.password}\nPortal: ${window.location.origin}/manager/login`
                      );
                      showToast('Credentials copied to clipboard!');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-bold text-emerald-800 ring-1 ring-emerald-300 hover:bg-emerald-100"
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </button>
                  </div>
                </div>
                <p>
                  <strong>Site:</strong> {issuedCreds.propertyName} ({issuedCreds.propertyType})
                </p>
                <p>
                  <strong>Login ID:</strong>{' '}
                  <code className="rounded bg-white px-1.5 py-0.5 font-bold">
                    {issuedCreds.loginId}
                  </code>
                </p>
                <p>
                  <strong>Email:</strong> {issuedCreds.email}
                </p>
                <p>
                  <strong>Password:</strong>{' '}
                  <code className="rounded bg-white px-1.5 py-0.5 font-bold">
                    {showMgrCredPassword ? issuedCreds.password : '••••••••••••'}
                  </code>
                </p>
              </div>
            )}
          </div>

          {/* Manager Directory */}
          <div className="lg:col-span-2 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Provisioned Property Managers ({managers.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Each Manager ID can sign in at <code>/manager/login</code> and control only their assigned property.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Manager ID</th>
                    <th className="px-4 py-3">Name & Email</th>
                    <th className="px-4 py-3">Assigned Site</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {managers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                        No Manager accounts provisioned yet. Use the form to create a Manager ID.
                      </td>
                    </tr>
                  ) : (
                    managers.map((m) => (
                      <tr key={m.userId}>
                        <td className="px-4 py-3">
                          <span className="rounded-lg bg-indigo-50 px-2 py-1 font-mono text-[11px] font-extrabold text-indigo-800 ring-1 ring-indigo-200">
                            {m.loginId || m.userId}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{m.name}</p>
                          <p className="text-[11px] text-slate-500">{m.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={m.restaurantId || ''}
                            onChange={(e) => handleReassignManager(m.userId, e.target.value)}
                            className="max-w-[200px] rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold"
                          >
                            <option value="" disabled>
                              Unassigned
                            </option>
                            {allRestaurants.map((r) => (
                              <option key={r.restaurantId} value={r.restaurantId}>
                                [{r.type}] {r.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              m.isActive
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {m.isActive ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {resetPwdUserId === m.userId ? (
                              <div className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-1.5">
                                <div className="relative">
                                  <input
                                    type={showResetMgrPassword ? 'text' : 'password'}
                                    value={resetPwdValue}
                                    onChange={(e) => setResetPwdValue(e.target.value)}
                                    placeholder="New pass (6+)"
                                    className="w-32 rounded-lg border border-slate-200 bg-white px-2 py-1 pr-12 text-[11px]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowResetMgrPassword(!showResetMgrPassword)}
                                    className="absolute right-1 top-1/2 -translate-y-1/2 px-1 text-[10px] font-bold text-indigo-600 hover:text-indigo-800"
                                  >
                                    {showResetMgrPassword ? 'Hide' : 'Review'}
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
                                    let rand = '';
                                    for (let i = 0; i < 4; i++) rand += chars.charAt(Math.floor(Math.random() * chars.length));
                                    setResetPwdValue(`Mgr#${rand}!${Math.floor(10 + Math.random() * 90)}`);
                                    setShowResetMgrPassword(true);
                                  }}
                                  className="rounded-lg border border-indigo-200 bg-white px-1.5 py-1 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                                >
                                  Suggest
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleResetManagerPassword(m.userId)}
                                  className="rounded-lg bg-indigo-600 px-2 py-1 font-bold text-white hover:bg-indigo-700"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetPwdUserId(null);
                                    setResetPwdValue('');
                                  }}
                                  className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-slate-100"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setResetPwdUserId(m.userId);
                                  setResetPwdValue('');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50"
                              >
                                <KeyRound className="h-3 w-3" /> Review / Reset Pass
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleToggleManagerActive(m)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50"
                            >
                              {m.isActive ? 'Disable' : 'Enable'}
                            </button>
                            {confirmDeleteMgrId === m.userId ? (
                              <button
                                type="button"
                                onClick={() => handleDeleteManager(m.userId)}
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2 py-1 font-bold text-white"
                              >
                                <Check className="h-3 w-3" /> Delete
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMgrId(m.userId)}
                                className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                                title="Delete Manager"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PROPERTIES MANAGEMENT (WITH ACTIVATION KEYS & INITIAL QRs) */}
      {tab === 'properties' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4">
            <form
              onSubmit={handleCreateProperty}
              className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 space-y-3 text-xs h-fit"
            >
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                <Plus className="h-4 w-4 text-indigo-600" /> Register New Hotel / Hostel / Restaurant
              </h3>
              <input
                required
                value={propName}
                onChange={(e) => setPropName(e.target.value)}
                placeholder="Property Name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={propType}
                  onChange={(e) => setPropType(e.target.value as any)}
                  className="rounded-xl border border-slate-200 px-3 py-2 font-bold"
                >
                  <option value="HOTEL">Hotel</option>
                  <option value="HOSTEL">Hostel</option>
                  <option value="RESTAURANT">Restaurant</option>
                  <option value="CAFETERIA">Cafeteria</option>
                </select>
                <input
                  value={propCode}
                  onChange={(e) => setPropCode(e.target.value.toUpperCase())}
                  placeholder="ID (optional)"
                  className="rounded-xl border border-slate-200 px-3 py-2 font-mono uppercase"
                />
              </div>
              <input
                value={propAddress}
                onChange={(e) => setPropAddress(e.target.value)}
                placeholder="Address"
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={propPhone}
                  onChange={(e) => setPropPhone(e.target.value)}
                  placeholder="Contact Phone"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  value={propUpiId}
                  onChange={(e) => setPropUpiId(e.target.value)}
                  placeholder="UPI ID (opt)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-600">Initial Table QRs</label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    value={propTablesCount}
                    onChange={(e) => setPropTablesCount(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-600">Initial Room QRs</label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    value={propRoomsCount}
                    onChange={(e) => setPropRoomsCount(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 font-bold text-slate-800 cursor-pointer">
                <span>Also Create Manager ID Now</span>
                <input
                  type="checkbox"
                  checked={propDirectManager}
                  onChange={(e) => setPropDirectManager(e.target.checked)}
                />
              </label>

              {propDirectManager && (
                <div className="space-y-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={propMgrName}
                      onChange={(e) => setPropMgrName(e.target.value)}
                      placeholder="Manager Name"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                    />
                    <input
                      value={propMgrLoginId}
                      onChange={(e) => setPropMgrLoginId(e.target.value.toUpperCase())}
                      placeholder="Login ID (opt)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono uppercase"
                    />
                  </div>
                  <input
                    type="email"
                    required={propDirectManager}
                    value={propMgrEmail}
                    onChange={(e) => setPropMgrEmail(e.target.value)}
                    placeholder="Manager Email"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                  />
                  <input
                    type="password"
                    required={propDirectManager}
                    minLength={6}
                    value={propMgrPassword}
                    onChange={(e) => setPropMgrPassword(e.target.value)}
                    placeholder="Manager Password (min 6)"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                  />
                </div>
              )}

              <button
                type="submit"
                className="w-full rounded-xl bg-slate-900 py-2.5 font-bold text-white hover:bg-slate-800"
              >
                Create Property Site & QRs
              </button>
            </form>

            {issuedActivationKey && (
              <div className="rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-amber-900">
                    Activation Key Generated
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(
                        `Property: ${issuedActivationKey.name}\nProperty ID: ${issuedActivationKey.restaurantId}\nActivation Key: ${issuedActivationKey.accessCode}\nActivate at: ${window.location.origin}/manager/login`
                      );
                      showToast('Activation Key copied!');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-bold text-amber-900 ring-1 ring-amber-300"
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </button>
                </div>
                <p>
                  <strong>Property ID:</strong>{' '}
                  <code className="font-bold">{issuedActivationKey.restaurantId}</code>
                </p>
                <p>
                  <strong>Activation Key:</strong>{' '}
                  <code className="rounded bg-white px-1.5 py-0.5 font-bold text-amber-900">
                    {issuedActivationKey.accessCode}
                  </code>
                </p>
                <p className="text-[11px] text-amber-800">
                  Generated {issuedActivationKey.qrCount} initial QR codes. Share this Property ID & Key with the property manager or issue a direct Login ID in the Manager IDs tab.
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-2 grid gap-4 sm:grid-cols-2">
            {properties.map((r) => (
              <div
                key={r.restaurantId}
                className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                      {r.type}
                    </span>
                    <h4 className="mt-1 font-display text-base font-bold text-slate-900">
                      {r.name}
                    </h4>
                    <p className="font-mono text-[11px] text-slate-500">{r.restaurantId}</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      r.platformActive
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {r.platformActive ? 'Active' : 'Suspended'}
                  </span>
                </div>

                <p className="text-xs text-slate-600 line-clamp-2">
                  {r.address || 'No address added yet.'}
                </p>

                <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Manager:</span>
                    {r.manager ? (
                      <span className="font-bold text-slate-900">
                        {r.manager.name}{' '}
                        <span className="font-mono text-[10px] text-indigo-700">
                          ({r.manager.loginId || r.manager.email})
                        </span>
                      </span>
                    ) : (
                      <span className="font-semibold text-amber-700">Unclaimed</span>
                    )}
                  </div>
                  {r.managerAccessCode && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Activation Key:</span>
                      <div className="flex items-center gap-1.5">
                        <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-amber-800 ring-1 ring-amber-200">
                          {r.managerAccessCode}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleRegenerateKey(r.restaurantId)}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-100"
                        >
                          Regen
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-slate-500">
                    <span>
                      {r.tableCount} Tables · {r.roomCount} Rooms · {r.dishCount} Dishes
                    </span>
                    <span className="font-bold text-slate-900">₹{r.revenue.toFixed(0)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSiteId(r.restaurantId);
                        setTab('inspector');
                      }}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white hover:bg-indigo-700"
                    >
                      Control Site
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleTogglePropertyAxis(r.restaurantId, {
                          platformActive: !r.platformActive,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <Power className="h-3 w-3" />
                      {r.platformActive ? 'Suspend' : 'Activate'}
                    </button>
                  </div>
                  {confirmDeletePropId === r.restaurantId ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDeleteProperty(r.restaurantId)}
                        className="rounded-lg bg-rose-600 px-2.5 py-1 font-bold text-white"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePropId(null)}
                        className="rounded-lg border border-slate-200 p-1"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePropId(r.restaurantId)}
                      className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: PER-SITE FULL OPERATIONS INSPECTOR */}
      {tab === 'inspector' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-indigo-50 p-4 ring-1 ring-indigo-200">
            <div className="flex items-center gap-2.5">
              <Store className="h-5 w-5 text-indigo-700" />
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-900">
                  Developer Site Inspector
                </p>
                <p className="text-xs text-indigo-700">
                  Select any Hotel, Hostel, or Restaurant to directly control its orders, menu, QRs, payments, chefs, and settings.
                </p>
              </div>
            </div>
            <select
              value={effectiveSelectedSiteId}
              onChange={(e) => setSelectedSiteId(e.target.value)}
              className="rounded-xl border border-indigo-200 bg-white px-4 py-2 text-xs font-bold text-slate-900"
            >
              {allRestaurants.map((r) => (
                <option key={r.restaurantId} value={r.restaurantId}>
                  [{r.type}] {r.name} ({r.restaurantId})
                </option>
              ))}
            </select>
          </div>

          {effectiveSelectedSiteId ? (
            <PropertyOperationsPanel
              key={effectiveSelectedSiteId}
              restaurantId={effectiveSelectedSiteId}
              actorRole="DEVELOPER"
              onPropertyUpdated={refreshDeveloperData}
              onToast={showToast}
            />
          ) : (
            <div className="rounded-2xl bg-white p-10 text-center text-sm text-slate-500 ring-1 ring-slate-200">
              Create a property first to inspect its operations.
            </div>
          )}
        </div>
      )}

      {/* TAB 5: ALL ACCOUNTS ACROSS ALL SITES */}
      {tab === 'staff' && (
        <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Platform-Wide User Directory ({filteredStaff.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={staffSiteFilter}
                onChange={(e) => setStaffSiteFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold"
              >
                <option value="ALL">All Properties</option>
                {allRestaurants.map((r) => (
                  <option key={r.restaurantId} value={r.restaurantId}>
                    {r.name} ({r.restaurantId})
                  </option>
                ))}
              </select>
              {(['ALL', 'MANAGER', 'CHEF', 'CUSTOMER', 'DEVELOPER'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setStaffRoleFilter(r)}
                  className={`rounded-lg px-2.5 py-1 font-bold ${
                    staffRoleFilter === r
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Login ID / Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Assigned Site</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStaff.map((u) => (
                  <tr key={u.userId}>
                    <td className="px-4 py-3 font-bold text-slate-900">{u.name}</td>
                    <td className="px-4 py-3">
                      {u.loginId && (
                        <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                          {u.loginId}
                        </span>
                      )}
                      <span className="text-slate-600">{u.email}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          u.role === 'DEVELOPER'
                            ? 'bg-slate-900 text-white'
                            : u.role === 'MANAGER'
                            ? 'bg-indigo-100 text-indigo-800'
                            : u.role === 'CHEF'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {u.restaurantId ? (
                        <span>
                          <strong>{u.restaurantName || u.restaurantId}</strong>{' '}
                          <span className="font-mono text-[10px] text-slate-500">
                            ({u.restaurantId})
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-indigo-700 font-semibold">
                          <ShieldCheck className="h-3 w-3" /> All Sites
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-bold ${
                          u.isActive ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {u.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.userId !== user.userId && u.role !== 'DEVELOPER' && (
                        <button
                          type="button"
                          onClick={() => handleToggleAnyUser(u)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50"
                        >
                          {u.isActive ? 'Disable' : 'Enable'}
                        </button>
                      )}
                      {u.userId === user.userId && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                          <Lock className="h-3 w-3" /> Current Session
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
