import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  BedDouble,
  Building2,
  CheckCircle2,
  ChefHat,
  CreditCard,
  Download,
  ExternalLink,
  IndianRupee,
  Check,
  Copy,
  Globe,
  KeyRound,
  LayoutDashboard,
  PauseCircle,
  PlayCircle,
  Shield,
  Maximize2,
  Plus,
  QrCode,
  RefreshCw,
  Settings,
  ShoppingBag,
  Star,
  Trash2,
  TrendingUp,
  Users,
  Utensils,
  Wifi,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AvailabilityBadge, OrderStatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/useAuth';
import { api, getErrorMessage } from '../lib/api';
import { getSocket } from '../lib/socket';
import type {
  Category,
  DeveloperOverviewResponse,
  Dish,
  Order,
  PaymentRecord,
  QrCodeItem,
  QrNetworkInfo,
  Restaurant,
  RestaurantSettings,
  ReviewItem,
  RoomItem,
  TableItem,
} from '../types';

interface RestaurantDetailResponse {
  restaurant: Restaurant;
  settings: RestaurantSettings;
  categories: Category[];
  tables: TableItem[];
  rooms: RoomItem[];
}

interface AdminUserRow {
  userId: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'CHEF' | 'CUSTOMER';
  restaurantId: string | null;
  phone: string;
  isActive: boolean;
}

const CHART_COLORS = ['#4f46e5', '#f97316', '#10b981', '#0ea5e9', '#f59e0b', '#ef4444'];

function RestaurantSettingsForm({
  restaurant,
  settings,
  onSaved,
  onError,
}: {
  restaurant: Restaurant;
  settings: RestaurantSettings | null;
  onSaved: () => void;
  onError: (msg: string) => void;
}) {
  const [name, setName] = useState(restaurant.name);
  const [description, setDescription] = useState(restaurant.description || '');
  const [address, setAddress] = useState(restaurant.address || '');
  const [phone, setPhone] = useState(restaurant.phone || '');
  const [openTime, setOpenTime] = useState(restaurant.openingTime || '07:00');
  const [closeTime, setCloseTime] = useState(restaurant.closingTime || '23:00');
  const [isOpen, setIsOpen] = useState(restaurant.isOpen);

  const [upiId, setUpiId] = useState(settings?.upiId || '');
  const [razorpayEnabled, setRazorpayEnabled] = useState(settings?.razorpayEnabled ?? true);
  const [razorpayKeyId, setRazorpayKeyId] = useState(settings?.razorpayKeyId || '');
  const [razorpaySecret, setRazorpaySecret] = useState('');
  const [cashEnabled, setCashEnabled] = useState(settings?.cashEnabled ?? true);
  const [taxRate, setTaxRate] = useState(String(settings?.taxRate ?? 5));
  const [serviceChargeRate, setServiceChargeRate] = useState(String(settings?.serviceChargeRate ?? 0));
  const [autoAcceptOrders, setAutoAcceptOrders] = useState(settings?.autoAcceptOrders ?? false);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put(`/restaurants/${restaurant.restaurantId}`, {
        name: name.trim(),
        description: description.trim(),
        address: address.trim(),
        phone: phone.trim(),
        openingTime: openTime,
        closingTime: closeTime,
        isOpen,
      });
      await api.put(`/restaurants/${restaurant.restaurantId}/settings`, {
        upiId: upiId.trim(),
        razorpayEnabled,
        razorpayKeyId: razorpayKeyId.trim(),
        razorpayKeySecret: razorpaySecret.trim() || undefined,
        cashEnabled,
        taxRate: Number(taxRate),
        serviceChargeRate: Number(serviceChargeRate),
        autoAcceptOrders,
      });
      setRazorpaySecret('');
      onSaved();
    } catch (err) {
      onError(getErrorMessage(err, 'Failed to save configuration.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="max-w-3xl rounded-2xl bg-white p-6 shadow-xs ring-1 ring-slate-200 space-y-5 text-xs"
    >
      <h3 className="font-display text-base font-bold text-slate-900">
        Property Profile, Hours & Payment Settings ({restaurant.restaurantId})
      </h3>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-bold text-slate-700">Restaurant / Hostel Name</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
          />
        </div>
        <div>
          <label className="mb-1 block font-bold text-slate-700">Phone</label>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block font-bold text-slate-700">Address</label>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block font-bold text-slate-700">Description</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-4">
        <div>
          <label className="mb-1 block font-bold text-slate-700">Opening Time</label>
          <input
            type="time"
            value={openTime}
            onChange={(e) => setOpenTime(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2"
          />
        </div>
        <div>
          <label className="mb-1 block font-bold text-slate-700">Closing Time</label>
          <input
            type="time"
            value={closeTime}
            onChange={(e) => setCloseTime(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2"
          />
        </div>
        <div className="flex items-end pb-2">
          <label className="flex items-center gap-2 font-bold text-slate-800">
            <input
              type="checkbox"
              checked={isOpen}
              onChange={(e) => setIsOpen(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            Accepting Orders Now
          </label>
        </div>
      </div>

      <div className="border-t border-slate-100 pt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-6">
          <label className="flex items-center gap-2 font-bold text-slate-800">
            <input
              type="checkbox"
              checked={razorpayEnabled}
              onChange={(e) => setRazorpayEnabled(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
            Enable Online UPI & Card Checkout (GPay, Paytm, PhonePe, Razorpay)
          </label>
          <label className="flex items-center gap-2 font-bold text-slate-800">
            <input
              type="checkbox"
              checked={cashEnabled}
              onChange={(e) => setCashEnabled(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            Enable Cash Payment
          </label>
          <label className="flex items-center gap-2 font-bold text-slate-800">
            <input
              type="checkbox"
              checked={autoAcceptOrders}
              onChange={(e) => setAutoAcceptOrders(e.target.checked)}
              className="h-4 w-4 accent-orange-600"
            />
            Auto-Accept Incoming Orders
          </label>
        </div>

        <div>
          <label className="mb-1 block font-bold text-slate-700">
            Merchant UPI ID (for GPay, Paytm, PhonePe QR)
          </label>
          <input
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder="yourrestaurant@okicici or yourmerchant@paytm"
            className="w-full max-w-md rounded-xl border border-slate-200 px-3 py-2 font-mono"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Customers choosing GPay, Paytm, PhonePe, or UPI get an instant scannable UPI QR + app intent link for this UPI ID.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block font-bold text-slate-700">Razorpay Key ID</label>
            <input
              value={razorpayKeyId}
              onChange={(e) => setRazorpayKeyId(e.target.value)}
              placeholder="rzp_test_..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-700">
              Razorpay Key Secret (leave blank to keep current)
            </label>
            <input
              type="password"
              value={razorpaySecret}
              onChange={(e) => setRazorpaySecret(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-xl border border-slate-200 px-3 py-2"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 max-w-md">
          <div>
            <label className="mb-1 block font-bold text-slate-700">Tax / GST Rate (%)</label>
            <input
              type="number"
              min="0"
              max="30"
              step="0.5"
              value={taxRate}
              onChange={(e) => setTaxRate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-700">Service Charge (%)</label>
            <input
              type="number"
              min="0"
              max="30"
              step="0.5"
              value={serviceChargeRate}
              onChange={(e) => setServiceChargeRate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
            />
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="rounded-xl bg-indigo-600 px-6 py-3 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
      >
        {saving ? 'Saving...' : 'Save Configuration'}
      </button>
    </form>
  );
}

export function AdminDashboardPage() {
  const { user, token, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();

  const [selectedRestId, setSelectedRestId] = useState('REST001');
  const [tab, setTab] = useState<'platform' | 'analytics' | 'payments' | 'qr' | 'catalog' | 'accounts' | 'settings'>('analytics');
  const [toast, setToast] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  // Developer SaaS Console forms
  const [devPropName, setDevPropName] = useState('');
  const [devPropId, setDevPropId] = useState('');
  const [devPropType, setDevPropType] = useState<'HOTEL' | 'RESTAURANT' | 'HOSTEL' | 'CAFETERIA'>('HOTEL');
  const [devTablesCount, setDevTablesCount] = useState('4');
  const [devRoomsCount, setDevRoomsCount] = useState('0');
  const [devCreateMgrNow, setDevCreateMgrNow] = useState(false);
  const [devMgrName, setDevMgrName] = useState('');
  const [devMgrEmail, setDevMgrEmail] = useState('');
  const [devMgrPassword, setDevMgrPassword] = useState('');
  const [devIssuing, setDevIssuing] = useState(false);
  const [issuedOnboarding, setIssuedOnboarding] = useState<{
    restaurantId: string;
    name: string;
    accessCode: string;
    managerEmail?: string;
    qrCount: number;
  } | null>(null);
  const [assignTargetRestId, setAssignTargetRestId] = useState<string | null>(null);
  const [assignMgrName, setAssignMgrName] = useState('');
  const [assignMgrEmail, setAssignMgrEmail] = useState('');
  const [assignMgrPassword, setAssignMgrPassword] = useState('');

  // Add Restaurant form
  const [newRestName, setNewRestName] = useState('');
  const [newRestId, setNewRestId] = useState('');
  const [newRestType, setNewRestType] = useState<'RESTAURANT' | 'HOTEL' | 'HOSTEL' | 'CAFETERIA'>('HOSTEL');

  // Table / Room / QR forms
  const [tableNum, setTableNum] = useState('');
  const [tableZone, setTableZone] = useState('Main Dining');
  const [roomNum, setRoomNum] = useState('');
  const [roomBlock, setRoomBlock] = useState('Block A');
  const [qrTargetType, setQrTargetType] = useState<'TABLE' | 'ROOM'>('TABLE');
  const [qrTargetId, setQrTargetId] = useState('');
  const [qrTargetLabel, setQrTargetLabel] = useState('');
  const [qrBaseUrlDraft, setQrBaseUrlDraft] = useState<string | null>(null);
  const [tunnelBusy, setTunnelBusy] = useState(false);
  const [savingPublicUrl, setSavingPublicUrl] = useState(false);
  const [previewQr, setPreviewQr] = useState<QrCodeItem | null>(null);
  const [copiedQrLink, setCopiedQrLink] = useState(false);

  // Category form
  const [catName, setCatName] = useState('');

  // Chef creation form & user filter
  const [chefName, setChefName] = useState('');
  const [chefEmail, setChefEmail] = useState('');
  const [chefPassword, setChefPassword] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'ALL' | 'ADMIN' | 'CHEF' | 'CUSTOMER'>('ALL');

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 4000);
  }

  const isAdmin = user?.role === 'ADMIN';
  const isDeveloper = Boolean(user?.isDeveloper);

  const { data: restaurants = [] } = useQuery<Restaurant[]>({
    queryKey: ['admin-restaurants'],
    enabled: isAdmin,
    queryFn: async () => {
      const res = await api.get('/restaurants?mine=true');
      return res.data.restaurants;
    },
  });

  const effectiveRestId =
    restaurants.length > 0 && !restaurants.some((r) => r.restaurantId === selectedRestId)
      ? restaurants[0].restaurantId
      : selectedRestId;

  const { data: detail } = useQuery<RestaurantDetailResponse>({
    queryKey: ['admin-rest-detail', effectiveRestId],
    enabled: isAdmin && Boolean(effectiveRestId),
    queryFn: async () => {
      const res = await api.get(`/restaurants/${effectiveRestId}`);
      return res.data;
    },
  });

  const { data: salesAnalytics } = useQuery({
    queryKey: ['analytics-sales', effectiveRestId],
    enabled: isAdmin && Boolean(effectiveRestId),
    refetchInterval: socketConnected ? false : 8000,
    queryFn: async () => (await api.get(`/analytics/sales?restaurantId=${effectiveRestId}`)).data,
  });

  const { data: orderAnalytics } = useQuery({
    queryKey: ['analytics-orders', effectiveRestId],
    enabled: isAdmin && Boolean(effectiveRestId),
    refetchInterval: socketConnected ? false : 8000,
    queryFn: async () => (await api.get(`/analytics/orders?restaurantId=${effectiveRestId}`)).data,
  });

  const { data: menuAnalytics } = useQuery({
    queryKey: ['analytics-menu', effectiveRestId],
    enabled: isAdmin && Boolean(effectiveRestId),
    queryFn: async () => (await api.get(`/analytics/menu?restaurantId=${effectiveRestId}`)).data,
  });

  const { data: orders = [] } = useQuery<Order[]>({
    queryKey: ['admin-orders', effectiveRestId],
    enabled: isAdmin && Boolean(effectiveRestId),
    refetchInterval: socketConnected ? false : 5000,
    queryFn: async () => (await api.get(`/orders/restaurant/${effectiveRestId}`)).data.orders,
  });

  const { data: payments = [] } = useQuery<PaymentRecord[]>({
    queryKey: ['admin-payments', effectiveRestId],
    enabled: isAdmin && Boolean(effectiveRestId),
    refetchInterval: socketConnected ? false : 8000,
    queryFn: async () => (await api.get(`/payments/restaurant/${effectiveRestId}`)).data.payments,
  });

  const { data: qrBundle } = useQuery<{ qrCodes: QrCodeItem[]; networkInfo?: QrNetworkInfo }>({
    queryKey: ['admin-qrs', effectiveRestId, qrBaseUrlDraft],
    enabled: isAdmin && Boolean(effectiveRestId),
    refetchInterval: (query) => {
      const st = query.state.data?.networkInfo?.tunnel?.status;
      return st === 'starting' ? 2500 : false;
    },
    queryFn: async () => {
      const qs = qrBaseUrlDraft?.trim()
        ? `?baseUrl=${encodeURIComponent(qrBaseUrlDraft.trim())}`
        : '';
      return (await api.get(`/qr/restaurant/${effectiveRestId}${qs}`)).data;
    },
  });
  const qrCodes = qrBundle?.qrCodes || [];
  const qrNetworkInfo = qrBundle?.networkInfo;
  const activeQrBaseUrl =
    (qrBaseUrlDraft !== null ? qrBaseUrlDraft.trim() : qrNetworkInfo?.recommendedBaseUrl) ||
    window.location.origin;

  const { data: dishes = [] } = useQuery<Dish[]>({
    queryKey: ['admin-dishes', effectiveRestId],
    enabled: isAdmin && Boolean(effectiveRestId),
    queryFn: async () => (await api.get(`/menu/${effectiveRestId}`)).data.dishes,
  });

  const { data: reviewsData } = useQuery<{
    summary: { averageRating: number | null; totalReviews: number };
    reviews: ReviewItem[];
  }>({
    queryKey: ['admin-reviews', effectiveRestId],
    enabled: isAdmin && Boolean(effectiveRestId),
    queryFn: async () => (await api.get(`/reviews/restaurant/${effectiveRestId}`)).data,
  });

  const { data: devOverview } = useQuery<DeveloperOverviewResponse>({
    queryKey: ['developer-overview'],
    enabled: isAdmin && isDeveloper,
    queryFn: async () => (await api.get('/developer/overview')).data,
  });

  const { data: usersList = [] } = useQuery<AdminUserRow[]>({
    queryKey: ['admin-users', effectiveRestId],
    enabled: isAdmin,
    queryFn: async () => (await api.get('/auth/users')).data.users,
  });

  // Real-time Socket.IO subscription for Admin order & revenue monitoring
  useEffect(() => {
    if (!isAdmin || !token || !effectiveRestId) return;
    const socket = getSocket();

    const joinRoom = () => {
      setSocketConnected(true);
      socket.emit('join:kitchen', { restaurantId: effectiveRestId, token });
    };
    const onDisconnect = () => setSocketConnected(false);

    if (socket.connected) joinRoom();
    socket.on('connect', joinRoom);
    socket.on('disconnect', onDisconnect);

    const refreshOrdersAndAnalytics = () => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders', effectiveRestId] });
      queryClient.invalidateQueries({ queryKey: ['admin-payments', effectiveRestId] });
      queryClient.invalidateQueries({ queryKey: ['analytics-sales', effectiveRestId] });
      queryClient.invalidateQueries({ queryKey: ['analytics-orders', effectiveRestId] });
      queryClient.invalidateQueries({ queryKey: ['analytics-menu', effectiveRestId] });
    };

    const refreshMenu = () => {
      queryClient.invalidateQueries({ queryKey: ['admin-dishes', effectiveRestId] });
    };

    socket.on('order:new', refreshOrdersAndAnalytics);
    socket.on('order:updated', refreshOrdersAndAnalytics);
    socket.on('menu:updated', refreshMenu);

    return () => {
      socket.off('connect', joinRoom);
      socket.off('disconnect', onDisconnect);
      socket.off('order:new', refreshOrdersAndAnalytics);
      socket.off('order:updated', refreshOrdersAndAnalytics);
      socket.off('menu:updated', refreshMenu);
    };
  }, [isAdmin, token, effectiveRestId, queryClient]);

  if (authLoading) {
    return <div className="p-10 text-center text-sm text-slate-500">Loading admin console...</div>;
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center p-4">
        <div className="max-w-md rounded-3xl bg-white p-7 text-center shadow-lg ring-1 ring-slate-200">
          <LayoutDashboard className="mx-auto h-12 w-12 text-indigo-600" />
          <h2 className="mt-3 font-display text-xl font-extrabold text-slate-900">
            Owner / Admin Access Required
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Sign in with an Admin account to manage restaurants, QR codes, staff, and analytics.
          </p>
          <p className="mt-3 rounded-xl bg-slate-50 p-2.5 text-xs text-slate-600">
            Demo Admin: <code>admin@smartserve.ai</code> / <code>admin123</code>
          </p>
          <Link
            to="/login?redirect=/admin"
            className="mt-5 inline-block w-full rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-700"
          >
            Sign In to Admin Console
          </Link>
        </div>
      </div>
    );
  }

  async function handleIssueHotelId(e: React.FormEvent) {
    e.preventDefault();
    setDevIssuing(true);
    try {
      const payload: Record<string, unknown> = {
        name: devPropName.trim(),
        type: devPropType,
        tablesCount: Number(devTablesCount) || 0,
        roomsCount: Number(devRoomsCount) || 0,
      };
      if (devPropId.trim()) payload.restaurantId = devPropId.trim().toUpperCase();
      if (devCreateMgrNow) {
        payload.managerName = devMgrName.trim();
        payload.managerEmail = devMgrEmail.trim();
        payload.managerPassword = devMgrPassword;
      }
      const res = await api.post('/developer/restaurants', payload);
      setIssuedOnboarding({
        restaurantId: res.data.restaurant.restaurantId,
        name: res.data.restaurant.name,
        accessCode: res.data.accessCode || '',
        managerEmail: res.data.manager?.email,
        qrCount: res.data.qrCount || 0,
      });
      setDevPropName('');
      setDevPropId('');
      setDevMgrName('');
      setDevMgrEmail('');
      setDevMgrPassword('');
      queryClient.invalidateQueries({ queryKey: ['developer-overview'] });
      queryClient.invalidateQueries({ queryKey: ['admin-restaurants'] });
      showToast(`Issued Property ID ${res.data.restaurant.restaurantId} for ${res.data.restaurant.name}!`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to issue Hotel/Restaurant ID.'));
    } finally {
      setDevIssuing(false);
    }
  }

  async function handleRegenerateAccessCode(restaurantId: string) {
    try {
      const res = await api.post(`/developer/restaurants/${restaurantId}/regenerate-code`);
      setIssuedOnboarding({
        restaurantId,
        name: restaurantId,
        accessCode: res.data.accessCode,
        qrCount: 0,
      });
      queryClient.invalidateQueries({ queryKey: ['developer-overview'] });
      showToast(`New activation key ${res.data.accessCode} generated for ${restaurantId}`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not regenerate activation key.'));
    }
  }

  async function handleAssignManagerSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!assignTargetRestId) return;
    try {
      await api.post(`/developer/restaurants/${assignTargetRestId}/assign-manager`, {
        name: assignMgrName.trim(),
        email: assignMgrEmail.trim(),
        password: assignMgrPassword,
      });
      showToast(`Manager ${assignMgrEmail.trim()} assigned to ${assignTargetRestId}!`);
      setAssignTargetRestId(null);
      setAssignMgrName('');
      setAssignMgrEmail('');
      setAssignMgrPassword('');
      queryClient.invalidateQueries({ queryKey: ['developer-overview'] });
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to assign manager.'));
    }
  }

  async function handleTogglePropertyStatus(restaurantId: string, nextActive: boolean) {
    try {
      await api.patch(`/developer/restaurants/${restaurantId}/status`, { platformActive: nextActive });
      queryClient.invalidateQueries({ queryKey: ['developer-overview'] });
      queryClient.invalidateQueries({ queryKey: ['admin-restaurants'] });
      showToast(`${restaurantId} is now ${nextActive ? 'Active' : 'Paused'}.`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to update property status.'));
    }
  }

  async function handleCreateRestaurant(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api.post('/restaurants', {
        restaurantId: newRestId.trim() || undefined,
        name: newRestName.trim(),
        type: newRestType,
      });
      setNewRestName('');
      setNewRestId('');
      await queryClient.invalidateQueries({ queryKey: ['admin-restaurants'] });
      setSelectedRestId(res.data.restaurant.restaurantId);
      showToast(`Created ${res.data.restaurant.name} (${res.data.restaurant.restaurantId})!`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to create restaurant.'));
    }
  }

  async function handleAddTable(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api.post(`/restaurants/${effectiveRestId}/tables`, {
        tableNumber: tableNum.trim(),
        zone: tableZone.trim() || 'Main Dining',
      });
      setTableNum('');
      queryClient.invalidateQueries({ queryKey: ['admin-rest-detail', effectiveRestId] });
      await api.post('/qr/generate', {
        restaurantId: effectiveRestId,
        targetType: 'TABLE',
        targetId: res.data.table.tableId,
        targetLabel: res.data.table.label,
        baseUrl: activeQrBaseUrl,
      });
      queryClient.invalidateQueries({ queryKey: ['admin-qrs', effectiveRestId] });
      showToast(`Added ${res.data.table.label} & generated QR code!`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to add table.'));
    }
  }

  async function handleAddRoom(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api.post(`/restaurants/${effectiveRestId}/rooms`, {
        roomNumber: roomNum.trim(),
        hostelBlock: roomBlock.trim() || 'Block A',
      });
      setRoomNum('');
      queryClient.invalidateQueries({ queryKey: ['admin-rest-detail', effectiveRestId] });
      await api.post('/qr/generate', {
        restaurantId: effectiveRestId,
        targetType: 'ROOM',
        targetId: res.data.room.roomId,
        targetLabel: res.data.room.label,
        baseUrl: activeQrBaseUrl,
      });
      queryClient.invalidateQueries({ queryKey: ['admin-qrs', effectiveRestId] });
      showToast(`Added ${res.data.room.label} & generated QR code!`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to add room.'));
    }
  }

  async function handleDeleteTable(tableId: string) {
    if (!window.confirm(`Delete table ${tableId} and its QR code?`)) return;
    try {
      await api.delete(`/restaurants/${effectiveRestId}/tables/${tableId}`);
      queryClient.invalidateQueries({ queryKey: ['admin-rest-detail', effectiveRestId] });
      queryClient.invalidateQueries({ queryKey: ['admin-qrs', effectiveRestId] });
      showToast(`Removed ${tableId}`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete table.'));
    }
  }

  async function handleDeleteRoom(roomId: string) {
    if (!window.confirm(`Delete room ${roomId} and its QR code?`)) return;
    try {
      await api.delete(`/restaurants/${effectiveRestId}/rooms/${roomId}`);
      queryClient.invalidateQueries({ queryKey: ['admin-rest-detail', effectiveRestId] });
      queryClient.invalidateQueries({ queryKey: ['admin-qrs', effectiveRestId] });
      showToast(`Removed ${roomId}`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete room.'));
    }
  }

  async function handleGenerateQr(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api.post('/qr/generate', {
        restaurantId: effectiveRestId,
        targetType: qrTargetType,
        targetId: qrTargetId.trim().toUpperCase(),
        targetLabel: qrTargetLabel.trim() || undefined,
        baseUrl: activeQrBaseUrl,
      });
      setQrTargetId('');
      setQrTargetLabel('');
      queryClient.invalidateQueries({ queryKey: ['admin-qrs', effectiveRestId] });
      queryClient.invalidateQueries({ queryKey: ['admin-rest-detail', effectiveRestId] });
      showToast(`Generated QR for ${res.data.qrCode.targetUrl}`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to generate QR code.'));
    }
  }

  async function handleGenerateAllQrs(overrideBaseUrl?: string) {
    try {
      const res = await api.post('/qr/generate-all', {
        restaurantId: effectiveRestId,
        baseUrl: overrideBaseUrl || activeQrBaseUrl,
      });
      queryClient.invalidateQueries({ queryKey: ['admin-qrs', effectiveRestId] });
      queryClient.invalidateQueries({ queryKey: ['qr-codes', effectiveRestId] });
      showToast(`Synced ${res.data.count} QR codes for ${effectiveRestId}!`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to bulk generate QR codes.'));
    }
  }

  async function handleTogglePublicTunnel(enable: boolean) {
    setTunnelBusy(true);
    try {
      const res = await api.post(enable ? '/qr/tunnel/start' : '/qr/tunnel/stop');
      const tunnelUrl: string | null = res.data.tunnel?.publicUrl || null;
      if (enable && tunnelUrl) {
        setQrBaseUrlDraft(null);
        await api.post('/qr/generate-all', {
          restaurantId: effectiveRestId,
          baseUrl: tunnelUrl,
        });
        showToast(`Worldwide QR active on ${tunnelUrl}! Customers on 4G/5G can scan now.`);
      } else if (!enable) {
        setQrBaseUrlDraft(null);
        showToast('Public internet tunnel stopped.');
      } else if (res.data.tunnel?.error) {
        showToast(`Tunnel error: ${res.data.tunnel.error}`);
      }
      queryClient.invalidateQueries({ queryKey: ['admin-qrs', effectiveRestId] });
      queryClient.invalidateQueries({ queryKey: ['qr-codes', effectiveRestId] });
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not change public internet tunnel state.'));
    } finally {
      setTunnelBusy(false);
    }
  }

  async function handleSaveCustomPublicUrl(clear = false) {
    setSavingPublicUrl(true);
    try {
      const target = clear ? '' : (qrBaseUrlDraft ?? qrNetworkInfo?.recommendedBaseUrl ?? '').trim();
      const res = await api.put('/qr/public-base-url', { baseUrl: target });
      setQrBaseUrlDraft(null);
      const nextUrl = res.data.networkInfo?.recommendedBaseUrl;
      await api.post('/qr/generate-all', {
        restaurantId: effectiveRestId,
        baseUrl: nextUrl,
      });
      queryClient.invalidateQueries({ queryKey: ['admin-qrs', effectiveRestId] });
      queryClient.invalidateQueries({ queryKey: ['qr-codes', effectiveRestId] });
      showToast(
        clear
          ? 'Cleared saved custom public URL.'
          : `Saved ${target} & updated all QR codes for external scanning!`
      );
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save custom public URL.'));
    } finally {
      setSavingPublicUrl(false);
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.post(`/restaurants/${effectiveRestId}/categories`, { name: catName.trim() });
      setCatName('');
      queryClient.invalidateQueries({ queryKey: ['admin-rest-detail', effectiveRestId] });
      showToast('Category added!');
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not add category.'));
    }
  }

  async function handleCreateChef(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.post('/auth/chefs', {
        name: chefName.trim(),
        email: chefEmail.trim(),
        password: chefPassword,
        restaurantId: effectiveRestId,
      });
      setChefName('');
      setChefEmail('');
      setChefPassword('');
      queryClient.invalidateQueries({ queryKey: ['admin-users', effectiveRestId] });
      showToast('Chef account created!');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to create chef account.'));
    }
  }

  async function handleToggleUser(u: AdminUserRow) {
    try {
      await api.patch(`/auth/users/${u.userId}/status`, { isActive: !u.isActive });
      queryClient.invalidateQueries({ queryKey: ['admin-users', effectiveRestId] });
      showToast(`${u.name} is now ${!u.isActive ? 'Active' : 'Disabled'}.`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update user status.'));
    }
  }

  async function handleRoleChange(u: AdminUserRow, nextRole: 'CHEF' | 'CUSTOMER') {
    try {
      await api.patch(`/auth/users/${u.userId}/role`, {
        role: nextRole,
        restaurantId: effectiveRestId,
      });
      queryClient.invalidateQueries({ queryKey: ['admin-users', effectiveRestId] });
      showToast(`Updated ${u.name}'s role to ${nextRole}.`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not change user role.'));
    }
  }

  async function handleRemoveUser(u: AdminUserRow) {
    if (!window.confirm(`Permanently remove ${u.role.toLowerCase()} "${u.name}" (${u.email})?`)) {
      return;
    }
    try {
      await api.delete(`/auth/users/${u.userId}`);
      queryClient.invalidateQueries({ queryKey: ['admin-users', effectiveRestId] });
      showToast(`Removed ${u.name} (${u.role}).`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not remove user account.'));
    }
  }

  async function handleUpdatePaymentStatus(paymentId: string, status: 'PAID' | 'REFUNDED') {
    try {
      await api.put(`/payments/${paymentId}/status`, { status });
      queryClient.invalidateQueries({ queryKey: ['admin-payments', effectiveRestId] });
      queryClient.invalidateQueries({ queryKey: ['admin-orders', effectiveRestId] });
      queryClient.invalidateQueries({ queryKey: ['analytics-sales', effectiveRestId] });
      showToast(`Payment ${paymentId} marked ${status}`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update payment status.'));
    }
  }

  const dailyRev: Array<{ day: string; revenue: number; orders: number }> =
    salesAnalytics?.dailyRevenue || [];
  const statusPie: Array<{ name: string; value: number }> = (orderAnalytics?.byStatus || []).map(
    (s: any) => ({ name: s.status.replace(/_/g, ' '), value: s.count })
  );
  const filteredUsers =
    userRoleFilter === 'ALL'
      ? usersList
      : usersList.filter((u) => u.role === userRoleFilter);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {toast && (
        <div className="fixed right-4 bottom-4 z-50 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Top Bar & Restaurant Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
            {isDeveloper ? <Shield className="h-6 w-6" /> : <LayoutDashboard className="h-6 w-6" />}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl font-extrabold text-slate-900">
                {isDeveloper ? 'Developer Platform & SaaS Console' : `${detail?.restaurant?.name || effectiveRestId} Manager`}
              </h1>
              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                isDeveloper ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-100 text-emerald-800'
              }`}>
                {isDeveloper ? 'Developer Super Admin' : `Property ID: ${effectiveRestId}`}
              </span>
            </div>
            <p className="flex items-center gap-2 text-xs text-slate-500">
              <span>
                {isDeveloper
                  ? 'Issue Hotel/Restaurant IDs, activation keys & oversee every property on the site'
                  : 'Manage your own hotel or restaurant menu, QR codes, chefs, payments & analytics'}
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <Wifi className={`h-3 w-3 ${socketConnected ? 'text-emerald-500' : 'text-amber-500'}`} />
                {socketConnected ? 'Live Sync' : 'Auto-Polling'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isDeveloper && (
            <button
              type="button"
              onClick={() => setTab('platform')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Issue Hotel ID
            </button>
          )}
          {(isDeveloper || restaurants.length > 1) ? (
            <select
              value={effectiveRestId}
              onChange={(e) => setSelectedRestId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800"
            >
              {restaurants.map((r) => (
                <option key={r.restaurantId} value={r.restaurantId}>
                  {r.name} ({r.restaurantId})
                </option>
              ))}
            </select>
          ) : (
            <span className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs font-bold text-slate-800">
              ID: {effectiveRestId}
            </span>
          )}

          <Link
            to="/chef"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
          >
            <ChefHat className="h-4 w-4" />
            Open Chef View
          </Link>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          ...(isDeveloper
            ? [{ id: 'platform' as const, label: `Developer SaaS (${devOverview?.summary?.totalProperties ?? restaurants.length} Hotels)`, icon: Shield }]
            : []),
          { id: 'analytics' as const, label: 'Revenue & Orders', icon: BarChart3 },
          { id: 'payments' as const, label: `Payments (${payments.length})`, icon: CreditCard },
          { id: 'qr' as const, label: 'QR, Tables & Rooms', icon: QrCode },
          { id: 'catalog' as const, label: 'Categories, Dishes & Reviews', icon: Utensils },
          { id: 'accounts' as const, label: 'Properties & Users', icon: Users },
          { id: 'settings' as const, label: 'Hours & Settings', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition ${
                tab === item.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 0: Developer SaaS Platform Console */}
      {tab === 'platform' && isDeveloper && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
              <p className="text-xs font-bold text-slate-500">TOTAL HOTELS &amp; RESTAURANTS</p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {devOverview?.summary?.totalProperties ?? 0}
              </p>
              <p className="mt-1 text-xs text-emerald-700 font-medium">
                {devOverview?.summary?.activeProperties ?? 0} Active Sites
              </p>
            </div>
            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
              <p className="text-xs font-bold text-slate-500">MANAGER-CLAIMED IDS</p>
              <p className="mt-2 text-2xl font-extrabold text-indigo-700">
                {devOverview?.summary?.claimedProperties ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">Independent Manager Accounts</p>
            </div>
            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
              <p className="text-xs font-bold text-slate-500">PLATFORM ORDERS</p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {devOverview?.summary?.totalOrders ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">Across all client sites</p>
            </div>
            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
              <p className="text-xs font-bold text-slate-500">TOTAL PLATFORM GMV</p>
              <p className="mt-2 text-2xl font-extrabold text-emerald-700">
                ₹{(devOverview?.summary?.totalRevenue ?? 0).toFixed(2)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Live multi-tenant billing</p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-5">
            {/* Issue New Property ID Form */}
            <form
              onSubmit={handleIssueHotelId}
              className="lg:col-span-2 rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200 space-y-3 text-xs"
            >
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                <KeyRound className="h-4 w-4 text-indigo-600" /> Issue ID to a Hotel / Restaurant
              </h3>
              <p className="text-[11px] text-slate-500">
                Create a unique Property ID + Activation Key (or direct manager login) so a hotel manager can run and manage their own site independently.
              </p>

              <input
                required
                value={devPropName}
                onChange={(e) => setDevPropName(e.target.value)}
                placeholder="Hotel / Restaurant Name (e.g., Hotel Taj Palace)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={devPropId}
                  onChange={(e) => setDevPropId(e.target.value.toUpperCase())}
                  placeholder="Custom ID (e.g. TAJ01)"
                  className="rounded-xl border border-slate-200 px-3 py-2.5 font-mono uppercase"
                />
                <select
                  value={devPropType}
                  onChange={(e) => setDevPropType(e.target.value as any)}
                  className="rounded-xl border border-slate-200 px-3 py-2.5 font-bold"
                >
                  <option value="HOTEL">Hotel</option>
                  <option value="RESTAURANT">Restaurant</option>
                  <option value="HOSTEL">Hostel</option>
                  <option value="CAFETERIA">Cafeteria</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-bold text-slate-600">Initial Tables + QRs</label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    value={devTablesCount}
                    onChange={(e) => setDevTablesCount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-600">Initial Rooms + QRs</label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    value={devRoomsCount}
                    onChange={(e) => setDevRoomsCount(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1 font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={devCreateMgrNow}
                  onChange={(e) => setDevCreateMgrNow(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
                Create Manager Login directly instead of Activation Key
              </label>

              {devCreateMgrNow && (
                <div className="space-y-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                  <input
                    required
                    value={devMgrName}
                    onChange={(e) => setDevMgrName(e.target.value)}
                    placeholder="Manager Full Name"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                  />
                  <input
                    type="email"
                    required
                    value={devMgrEmail}
                    onChange={(e) => setDevMgrEmail(e.target.value)}
                    placeholder="manager@hotel.com"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={devMgrPassword}
                    onChange={(e) => setDevMgrPassword(e.target.value)}
                    placeholder="Initial Password (min 6 chars)"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={devIssuing}
                className="w-full rounded-xl bg-indigo-600 py-2.5 font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {devIssuing ? 'Provisioning Property...' : 'Generate Hotel ID & Onboarding Kit'}
              </button>

              {issuedOnboarding && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 space-y-2">
                  <p className="font-bold text-emerald-900">
                    Ready to Share: {issuedOnboarding.name}
                  </p>
                  <div className="space-y-1 font-mono text-[11px] text-emerald-900">
                    <div>Property ID: <span className="font-bold">{issuedOnboarding.restaurantId}</span></div>
                    {issuedOnboarding.accessCode ? (
                      <div>Activation Key: <span className="font-bold">{issuedOnboarding.accessCode}</span></div>
                    ) : (
                      <div>Manager Email: <span className="font-bold">{issuedOnboarding.managerEmail}</span></div>
                    )}
                    {issuedOnboarding.qrCount > 0 && (
                      <div>Pre-built Table/Room QRs: {issuedOnboarding.qrCount}</div>
                    )}
                  </div>
                  {issuedOnboarding.accessCode && (
                    <button
                      type="button"
                      onClick={async () => {
                        const base = qrNetworkInfo?.recommendedBaseUrl || window.location.origin;
                        const link = `${base}/admin/login?propertyId=${issuedOnboarding.restaurantId}&code=${issuedOnboarding.accessCode}`;
                        try {
                          await navigator.clipboard.writeText(
                            `Hotel/Restaurant ID: ${issuedOnboarding.restaurantId}\nActivation Key: ${issuedOnboarding.accessCode}\nClaim Link: ${link}`
                          );
                          showToast('Copied Hotel ID, Activation Key & Claim Link!');
                        } catch {
                          showToast(`Invite link: ${link}`);
                        }
                      }}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-[11px] font-bold text-white hover:bg-emerald-700"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy Hotel ID + Key + Invite Link
                    </button>
                  )}
                </div>
              )}
            </form>

            {/* All Client Hotels & Restaurants Directory */}
            <div className="lg:col-span-3 rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900">
                  All Client Hotels &amp; Restaurants ({devOverview?.properties?.length ?? 0})
                </h3>
              </div>

              {assignTargetRestId && (
                <form
                  onSubmit={handleAssignManagerSubmit}
                  className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-indigo-950">
                      Assign New Hotel Manager for {assignTargetRestId}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAssignTargetRestId(null)}
                      className="text-slate-500 hover:text-slate-800"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <input
                      required
                      value={assignMgrName}
                      onChange={(e) => setAssignMgrName(e.target.value)}
                      placeholder="Manager Name"
                      className="rounded-lg border border-indigo-200 bg-white px-2.5 py-2"
                    />
                    <input
                      type="email"
                      required
                      value={assignMgrEmail}
                      onChange={(e) => setAssignMgrEmail(e.target.value)}
                      placeholder="manager@hotel.com"
                      className="rounded-lg border border-indigo-200 bg-white px-2.5 py-2"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={assignMgrPassword}
                      onChange={(e) => setAssignMgrPassword(e.target.value)}
                      placeholder="Password"
                      className="rounded-lg border border-indigo-200 bg-white px-2.5 py-2"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-indigo-600 px-3.5 py-1.5 font-bold text-white hover:bg-indigo-700"
                  >
                    Create &amp; Bind Manager Login
                  </button>
                </form>
              )}

              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {(devOverview?.properties || []).map((prop) => (
                  <div
                    key={prop.restaurantId}
                    className={`rounded-2xl border p-4 text-xs space-y-2.5 ${
                      prop.platformActive ? 'border-slate-200 bg-slate-50/60' : 'border-rose-200 bg-rose-50/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-extrabold text-indigo-700">{prop.restaurantId}</span>
                          <span className="font-display text-sm font-bold text-slate-900">{prop.name}</span>
                          <span className="rounded-md bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                            {prop.type}
                          </span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            prop.platformActive ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                          }`}>
                            {prop.platformActive ? 'ACTIVE' : 'PAUSED'}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600">
                          Manager:{' '}
                          {prop.manager ? (
                            <span className="font-semibold text-slate-800">
                              {prop.manager.name} ({prop.manager.email})
                              {prop.manager.isDeveloper ? ' · Developer Default' : ''}
                            </span>
                          ) : (
                            <span className="text-amber-700 font-semibold">Unclaimed</span>
                          )}
                        </p>
                        {prop.managerAccessCode && (
                          <p className="mt-0.5 font-mono text-[11px] text-indigo-700">
                            Pending Activation Key: <span className="font-bold">{prop.managerAccessCode}</span>
                          </p>
                        )}
                      </div>

                      <div className="text-right font-mono text-[11px] text-slate-600">
                        <div>{prop.tableCount} Tables · {prop.roomCount} Rooms</div>
                        <div className="font-bold text-slate-900">
                          {prop.orderCount} Orders · ₹{prop.revenue.toFixed(0)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRestId(prop.restaurantId);
                          setTab('analytics');
                        }}
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                      >
                        Manage Property
                      </button>
                      <button
                        type="button"
                        onClick={() => setAssignTargetRestId(prop.restaurantId)}
                        className="rounded-lg bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100"
                      >
                        Assign Manager Login
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRegenerateAccessCode(prop.restaurantId)}
                        className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                      >
                        New Activation Key
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePropertyStatus(prop.restaurantId, !prop.platformActive)}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-bold ${
                          prop.platformActive
                            ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100'
                            : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100'
                        }`}
                      >
                        {prop.platformActive ? (
                          <><PauseCircle className="h-3.5 w-3.5" /> Pause</>
                        ) : (
                          <><PlayCircle className="h-3.5 w-3.5" /> Activate</>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: Analytics & Orders (Recharts) */}
      {tab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                TOTAL REVENUE
                <IndianRupee className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                ₹{(salesAnalytics?.summary?.totalRevenue ?? 0).toFixed(2)}
              </p>
              <p className="mt-1 text-xs text-emerald-700 font-medium">
                Paid: ₹{(salesAnalytics?.summary?.paidRevenue ?? 0).toFixed(2)}
              </p>
            </div>

            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                TOTAL ORDERS
                <ShoppingBag className="h-4 w-4 text-indigo-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {salesAnalytics?.summary?.totalOrders ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Avg Order: ₹{(salesAnalytics?.summary?.avgOrderValue ?? 0).toFixed(2)}
              </p>
            </div>

            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                TODAY&apos;S REVENUE
                <TrendingUp className="h-4 w-4 text-orange-500" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                ₹{(salesAnalytics?.summary?.todayRevenue ?? 0).toFixed(2)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Avg Prep: {orderAnalytics?.avgEstimatedPrepMinutes ?? 0} mins
              </p>
            </div>

            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                QR & RATINGS
                <QrCode className="h-4 w-4 text-violet-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">{qrCodes.length} QRs</p>
              <p className="mt-1 text-xs text-slate-500">
                {detail?.tables.length || 0} Tables · {detail?.rooms.length || 0} Rooms ·{' '}
                {reviewsData?.summary?.averageRating ? `${reviewsData.summary.averageRating}★` : 'No ratings'}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Recharts Daily Revenue & Orders Chart */}
            <div className="lg:col-span-2 rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
              <h3 className="font-display text-base font-bold text-slate-900">
                Daily Revenue & Order Volume (Recharts)
              </h3>
              <div className="mt-4 h-60 w-full">
                {dailyRev.length === 0 ? (
                  <p className="flex h-full items-center justify-center text-xs text-slate-400">
                    No sales data yet.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dailyRev}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="revenue" name="Revenue (₹)" fill="#4f46e5" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Recharts Order Status Distribution */}
            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
              <h3 className="font-display text-base font-bold text-slate-900">
                Orders by Status
              </h3>
              <div className="mt-4 h-60 w-full">
                {statusPie.length === 0 ? (
                  <p className="flex h-full items-center justify-center text-xs text-slate-400">
                    No order breakdown yet.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusPie}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={42}
                        outerRadius={74}
                        paddingAngle={3}
                      >
                        {statusPie.map((_, index) => (
                          <Cell key={index} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Top Dishes */}
            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
              <h3 className="font-display text-base font-bold text-slate-900">
                Top Selling Dishes
              </h3>
              <div className="mt-4 space-y-2.5">
                {(menuAnalytics?.topDishes || []).length === 0 ? (
                  <p className="text-xs text-slate-400">No dish sales recorded yet.</p>
                ) : (
                  (menuAnalytics?.topDishes || []).map((td: any, i: number) => (
                    <div
                      key={td.dishName + i}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-100 font-bold text-indigo-700">
                          #{i + 1}
                        </span>
                        <div>
                          <p className="font-bold text-slate-900">{td.dishName}</p>
                          <p className="text-[11px] text-slate-500">{td.dishId || 'Snapshot'}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-extrabold text-slate-900">
                          ₹{Number(td.totalRevenue).toFixed(0)}
                        </p>
                        <p className="text-[11px] text-slate-500">{td.totalQuantity} sold</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* All Orders Table */}
            <div className="lg:col-span-2 overflow-hidden rounded-2xl bg-white shadow-xs ring-1 ring-slate-200">
              <div className="border-b border-slate-200 px-5 py-4">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Live Order Monitoring ({orders.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 font-bold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Order ID</th>
                      <th className="px-4 py-3">Table / Room</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Items</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Payment</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {orders.map((ord) => (
                      <tr key={ord.orderId}>
                        <td className="px-4 py-3 font-bold text-slate-900">{ord.orderId}</td>
                        <td className="px-4 py-3 font-medium">{ord.locationLabel}</td>
                        <td className="px-4 py-3 text-slate-600">{ord.customerName}</td>
                        <td className="px-4 py-3 text-slate-600">
                          {ord.items.map((i) => `${i.quantity}× ${i.dishName}`).join(', ')}
                        </td>
                        <td className="px-4 py-3 font-extrabold">₹{ord.totalAmount.toFixed(2)}</td>
                        <td className="px-4 py-3">
                          {ord.paymentMethod} ·{' '}
                          <span
                            className={
                              ord.paymentStatus === 'PAID'
                                ? 'font-bold text-emerald-700'
                                : 'font-bold text-amber-700'
                            }
                          >
                            {ord.paymentStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <OrderStatusBadge status={ord.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Payment Management */}
      {tab === 'payments' && (
        <div className="overflow-hidden rounded-2xl bg-white shadow-xs ring-1 ring-slate-200">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Payment Transactions ({payments.length})
              </h3>
              <p className="text-xs text-slate-500">
                Verify Razorpay references, mark Cash payments collected, or record refunds
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Payment ID</th>
                  <th className="px-4 py-3">Order & Location</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Gateway Ref</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.paymentId}>
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">{p.paymentId}</td>
                    <td className="px-4 py-3">
                      <span className="font-bold text-slate-800">{p.orderId}</span>
                      <span className="ml-1.5 text-slate-500">
                        ({p.locationLabel} · {p.customerName})
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold">{p.method}</td>
                    <td className="px-4 py-3 font-extrabold">₹{p.amount.toFixed(2)}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                      {p.razorpayPaymentId || p.razorpayOrderId || 'Counter Cash'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 font-bold ${
                          p.status === 'PAID'
                            ? 'bg-emerald-100 text-emerald-700'
                            : p.status === 'REFUNDED'
                            ? 'bg-indigo-100 text-indigo-700'
                            : p.status === 'FAILED'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5">
                      {p.status !== 'PAID' && (
                        <button
                          onClick={() => handleUpdatePaymentStatus(p.paymentId, 'PAID')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Mark Paid
                        </button>
                      )}
                      {p.status === 'PAID' && (
                        <button
                          onClick={() => handleUpdatePaymentStatus(p.paymentId, 'REFUNDED')}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50"
                        >
                          Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: QR Codes, Tables & Rooms */}
      {tab === 'qr' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Add Table */}
            <form
              onSubmit={handleAddTable}
              className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200 space-y-3 text-xs"
            >
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                <Utensils className="h-4 w-4 text-orange-500" /> Add Dining Table + QR
              </h3>
              <input
                required
                value={tableNum}
                onChange={(e) => setTableNum(e.target.value)}
                placeholder="Table Number (e.g., 07)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <input
                value={tableZone}
                onChange={(e) => setTableZone(e.target.value)}
                placeholder="Zone (e.g., Garden Patio)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-orange-600 py-2.5 font-bold text-white hover:bg-orange-700"
              >
                Create Table & QR
              </button>
            </form>

            {/* Add Hostel/Hotel Room */}
            <form
              onSubmit={handleAddRoom}
              className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200 space-y-3 text-xs"
            >
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                <BedDouble className="h-4 w-4 text-indigo-500" /> Add Hostel / Hotel Room + QR
              </h3>
              <input
                required
                value={roomNum}
                onChange={(e) => setRoomNum(e.target.value)}
                placeholder="Room Number (e.g., 304)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <input
                value={roomBlock}
                onChange={(e) => setRoomBlock(e.target.value)}
                placeholder="Hostel Block / Wing (e.g., Block B)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-indigo-600 py-2.5 font-bold text-white hover:bg-indigo-700"
              >
                Create Room & QR
              </button>
            </form>

            {/* Custom QR Generator */}
            <form
              onSubmit={handleGenerateQr}
              className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200 space-y-3 text-xs"
            >
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                <QrCode className="h-4 w-4 text-emerald-600" /> Generate Custom QR Code
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={qrTargetType}
                  onChange={(e) => setQrTargetType(e.target.value as 'TABLE' | 'ROOM')}
                  className="rounded-xl border border-slate-200 px-2.5 py-2 font-bold"
                >
                  <option value="TABLE">TABLE</option>
                  <option value="ROOM">ROOM</option>
                </select>
                <input
                  required
                  value={qrTargetId}
                  onChange={(e) => setQrTargetId(e.target.value)}
                  placeholder="ID (e.g. TABLE08)"
                  className="rounded-xl border border-slate-200 px-3 py-2 font-mono uppercase"
                />
              </div>
              <input
                value={qrTargetLabel}
                onChange={(e) => setQrTargetLabel(e.target.value)}
                placeholder="Display Label (e.g., Table 08)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-slate-900 py-2.5 font-bold text-white hover:bg-slate-800"
              >
                Generate QR Code
              </button>
            </form>
          </div>

          {/* Tables & Rooms Lists with Delete */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200 space-y-3 text-xs">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Registered Tables ({detail?.tables.length || 0})
              </h3>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {(detail?.tables || []).map((t) => (
                  <div
                    key={t.tableId}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2"
                  >
                    <div>
                      <span className="font-bold text-slate-900">{t.label}</span>
                      <span className="ml-2 font-mono text-[11px] text-slate-500">
                        {t.tableId} · {t.zone}
                      </span>
                    </div>
                    <button
                      onClick={() => handleDeleteTable(t.tableId)}
                      className="rounded-lg p-1 text-rose-500 hover:bg-rose-50"
                      title="Delete Table"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200 space-y-3 text-xs">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Registered Rooms ({detail?.rooms.length || 0})
              </h3>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {(detail?.rooms || []).map((r) => (
                  <div
                    key={r.roomId}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2"
                  >
                    <div>
                      <span className="font-bold text-slate-900">{r.label}</span>
                      <span className="ml-2 font-mono text-[11px] text-slate-500">
                        {r.roomId} · {r.hostelBlock}
                      </span>
                    </div>
                    <button
                      onClick={() => handleDeleteRoom(r.roomId)}
                      className="rounded-lg p-1 text-rose-500 hover:bg-rose-50"
                      title="Delete Room"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className={`rounded-2xl border p-4 space-y-3 text-xs ${
            qrNetworkInfo?.isPublicInternetReachable
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-amber-200 bg-amber-50/60'
          }`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                  <Globe className={`h-4 w-4 ${qrNetworkInfo?.isPublicInternetReachable ? 'text-emerald-600' : 'text-amber-600'}`} />
                  Cross-Network Internet QR (Scan from 4G / 5G / Any Wi-Fi)
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    qrNetworkInfo?.isPublicInternetReachable
                      ? 'bg-emerald-100 text-emerald-800'
                      : qrNetworkInfo?.tunnel?.status === 'starting'
                        ? 'bg-indigo-100 text-indigo-700'
                        : 'bg-amber-100 text-amber-800'
                  }`}>
                    {qrNetworkInfo?.isPublicInternetReachable
                      ? 'Public Internet Active'
                      : qrNetworkInfo?.tunnel?.status === 'starting'
                        ? 'Connecting Tunnel...'
                        : 'Local / Same Wi-Fi Only'}
                  </span>
                </h4>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  {qrNetworkInfo?.isPublicInternetReachable
                    ? 'QR codes below use your live HTTPS public URL — any customer on mobile data (4G/5G) or another Wi-Fi can scan them.'
                    : 'To let customers scan without being on the same Wi-Fi, click "Go Live on Any Network" to launch a free HTTPS tunnel, or save your public domain URL.'}
                </p>
                {qrNetworkInfo?.tunnel?.status === 'error' && qrNetworkInfo.tunnel.error && (
                  <p className="mt-1 text-[11px] font-semibold text-rose-700">
                    Tunnel notice: {qrNetworkInfo.tunnel.error}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {qrNetworkInfo?.tunnel?.status === 'active' ? (
                  <button
                    type="button"
                    disabled={tunnelBusy}
                    onClick={() => handleTogglePublicTunnel(false)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
                  >
                    {tunnelBusy ? 'Stopping...' : 'Stop Public Link'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={tunnelBusy || qrNetworkInfo?.tunnel?.status === 'starting'}
                    onClick={() => handleTogglePublicTunnel(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    {tunnelBusy || qrNetworkInfo?.tunnel?.status === 'starting'
                      ? 'Starting Public HTTPS Link...'
                      : 'Go Live on Any Network (4G/5G)'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleGenerateAllQrs()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Regenerate All QRs
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                value={qrBaseUrlDraft ?? qrNetworkInfo?.recommendedBaseUrl ?? window.location.origin}
                onChange={(e) => setQrBaseUrlDraft(e.target.value)}
                placeholder="https://your-public-domain.com or https://xxxx.trycloudflare.com"
                className="flex-1 min-w-[240px] rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                disabled={savingPublicUrl}
                onClick={() => handleSaveCustomPublicUrl(false)}
                className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {savingPublicUrl ? 'Saving...' : 'Save Public URL'}
              </button>
              {qrNetworkInfo?.savedPublicBaseUrl && (
                <button
                  type="button"
                  disabled={savingPublicUrl}
                  onClick={() => handleSaveCustomPublicUrl(true)}
                  className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                >
                  Clear Saved URL
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {qrNetworkInfo?.tunnel?.publicUrl && (
                <button
                  type="button"
                  onClick={() => setQrBaseUrlDraft(qrNetworkInfo.tunnel?.publicUrl || null)}
                  className="rounded-xl bg-indigo-50 px-2.5 py-1.5 font-mono text-[11px] font-bold text-indigo-800 ring-1 ring-indigo-200 hover:bg-indigo-100"
                >
                  Use Public Tunnel: {qrNetworkInfo.tunnel.publicUrl}
                </button>
              )}
              {(qrNetworkInfo?.lanUrls || []).map((lanUrl) => (
                <button
                  key={lanUrl}
                  type="button"
                  onClick={() => setQrBaseUrlDraft(lanUrl)}
                  className="rounded-xl bg-white px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                >
                  Same Wi-Fi: {lanUrl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-slate-900">
              Dynamic QR Gallery ({qrCodes.length})
            </h3>
            <button
              onClick={() => handleGenerateAllQrs()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync QRs for All Tables & Rooms
            </button>
          </div>

          {/* QR Code Gallery */}
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {qrCodes.map((qr) => (
              <div
                key={qr.qrId}
                className="flex flex-col items-center rounded-2xl bg-white p-4 text-center shadow-xs ring-1 ring-slate-200"
              >
                <img
                  src={qr.qrDataUrl}
                  alt={qr.targetLabel}
                  className="h-36 w-36 rounded-xl border border-slate-100 p-1.5"
                />
                <p className="mt-2.5 font-display text-sm font-extrabold text-slate-900">
                  {qr.targetLabel}
                </p>
                <p className="break-all text-[10px] font-mono text-slate-500">
                  {qr.fullUrl || qr.targetUrl}
                </p>
                <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                  Scans: {qr.scanCount}
                </p>
                <div className="mt-3 flex w-full gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewQr(qr)}
                    className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-indigo-50 py-2 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Maximize2 className="h-3 w-3" /> Scan
                  </button>
                  <a
                    href={qr.qrDataUrl}
                    download={`${qr.restaurantId}-${qr.targetId}-QR.png`}
                    className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-slate-100 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
                  >
                    <Download className="h-3 w-3" /> PNG
                  </a>
                  <Link
                    to={qr.targetUrl}
                    className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-orange-50 py-2 text-[11px] font-bold text-orange-700 hover:bg-orange-100"
                  >
                    <ExternalLink className="h-3 w-3" /> Open
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Categories, Dish Codes & Reviews */}
      {tab === 'catalog' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200 space-y-4">
              <h3 className="font-display text-base font-bold text-slate-900">Food Categories</h3>
              <form onSubmit={handleAddCategory} className="flex gap-2">
                <input
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="New category name"
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </form>
              <div className="space-y-2">
                {(detail?.categories || []).map((c) => (
                  <div
                    key={c.categoryId}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-900">{c.name}</span>
                      <span className="ml-2 font-mono text-[10px] text-slate-500">
                        {c.categoryId}
                      </span>
                    </div>
                    <button
                      onClick={async () => {
                        try {
                          await api.delete(`/restaurants/${effectiveRestId}/categories/${c.categoryId}`);
                          queryClient.invalidateQueries({ queryKey: ['admin-rest-detail', effectiveRestId] });
                        } catch (err) {
                          showToast(getErrorMessage(err, 'Cannot delete category.'));
                        }
                      }}
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2 rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
              <div className="flex items-center justify-between pb-3">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Registered Dishes ({dishes.length})
                </h3>
                <Link to="/chef" className="text-xs font-bold text-indigo-600 hover:underline">
                  Edit Dishes & Codes in Chef Portal →
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 font-bold uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Code / DB ID</th>
                      <th className="px-3 py-2.5">Name</th>
                      <th className="px-3 py-2.5">Category</th>
                      <th className="px-3 py-2.5">Price</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dishes.map((d) => (
                      <tr key={d.id ?? d.dishId}>
                        <td className="px-3 py-2.5 font-mono font-bold text-slate-800">
                          {d.dishId}
                          {d.id && <span className="ml-1 text-[10px] text-slate-400">#{d.id}</span>}
                        </td>
                        <td className="px-3 py-2.5 font-semibold">{d.name}</td>
                        <td className="px-3 py-2.5 text-slate-500">{d.categoryName}</td>
                        <td className="px-3 py-2.5 font-bold">₹{d.price}</td>
                        <td className="px-3 py-2.5">
                          <AvailabilityBadge
                            availability={d.availability}
                            stockQuantity={d.stockQuantity}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Diner Reviews Feed */}
          <div className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Customer Reviews ({reviewsData?.summary?.totalReviews || 0})
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                Avg {reviewsData?.summary?.averageRating ?? 'N/A'}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(reviewsData?.reviews || []).map((rv) => (
                <div key={rv.reviewId} className="rounded-xl bg-slate-50 p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{rv.customerName}</span>
                    <span className="font-bold text-amber-700">{rv.rating} ★</span>
                  </div>
                  {rv.dishName && (
                    <p className="font-semibold text-orange-600">{rv.dishName}</p>
                  )}
                  <p className="text-slate-600">{rv.comment || 'No comment left.'}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Restaurants & User Role Management */}
      {tab === 'accounts' && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Add Restaurant (Developer / Super Admin only) */}
          {isDeveloper && (
          <form
            onSubmit={handleCreateRestaurant}
            className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200 space-y-3 text-xs"
          >
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
              <Building2 className="h-4 w-4 text-indigo-600" /> Add New Restaurant / Hostel (SaaS)
            </h3>
            <input
              required
              value={newRestName}
              onChange={(e) => setNewRestName(e.target.value)}
              placeholder="Property Name (e.g., Emerald Hostel Mess)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                value={newRestId}
                onChange={(e) => setNewRestId(e.target.value)}
                placeholder="ID (optional, e.g. REST003)"
                className="rounded-xl border border-slate-200 px-3 py-2.5 font-mono uppercase"
              />
              <select
                value={newRestType}
                onChange={(e) => setNewRestType(e.target.value as any)}
                className="rounded-xl border border-slate-200 px-3 py-2.5 font-bold"
              >
                <option value="RESTAURANT">Restaurant</option>
                <option value="HOTEL">Hotel</option>
                <option value="HOSTEL">Hostel</option>
                <option value="CAFETERIA">Cafeteria</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-indigo-600 py-2.5 font-bold text-white hover:bg-indigo-700"
            >
              Create Restaurant
            </button>
          </form>
          )}

          {/* Create Chef Account */}
          <form
            onSubmit={handleCreateChef}
            className="rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200 space-y-3 text-xs"
          >
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
              <ChefHat className="h-4 w-4 text-amber-600" /> Create Chef Account for {effectiveRestId}
            </h3>
            <input
              required
              value={chefName}
              onChange={(e) => setChefName(e.target.value)}
              placeholder="Chef Full Name"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="email"
                required
                value={chefEmail}
                onChange={(e) => setChefEmail(e.target.value)}
                placeholder="chef3@smartserve.ai"
                className="rounded-xl border border-slate-200 px-3 py-2.5"
              />
              <input
                type="password"
                required
                minLength={6}
                value={chefPassword}
                onChange={(e) => setChefPassword(e.target.value)}
                placeholder="Password (min 6 chars)"
                className="rounded-xl border border-slate-200 px-3 py-2.5"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-amber-600 py-2.5 font-bold text-white hover:bg-amber-700"
            >
              Create Chef Account
            </button>
          </form>

          {/* Users & Role Directory */}
          <div className="lg:col-span-2 overflow-hidden rounded-2xl bg-white shadow-xs ring-1 ring-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <h3 className="font-display text-base font-bold text-slate-900">
                Staff & Customer Accounts ({filteredUsers.length})
              </h3>
              <div className="flex gap-1.5 text-xs">
                {(['ALL', 'CHEF', 'CUSTOMER', 'ADMIN'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setUserRoleFilter(r)}
                    className={`rounded-lg px-2.5 py-1 font-bold ${
                      userRoleFilter === r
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
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Restaurant</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => (
                    <tr key={u.userId}>
                      <td className="px-4 py-3 font-bold text-slate-900">{u.name}</td>
                      <td className="px-4 py-3 text-slate-600">{u.email}</td>
                      <td className="px-4 py-3">
                        {u.role === 'ADMIN' || u.userId === user?.userId ? (
                          <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-bold text-indigo-700">
                            {u.role}
                          </span>
                        ) : (
                          <select
                            value={u.role}
                            onChange={(e) =>
                              handleRoleChange(u, e.target.value as 'CHEF' | 'CUSTOMER')
                            }
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-bold text-slate-700"
                          >
                            <option value="CHEF">CHEF</option>
                            <option value="CUSTOMER">CUSTOMER</option>
                          </select>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono">{u.restaurantId || 'Scoped'}</td>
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
                        {u.userId !== user?.userId && u.role !== 'ADMIN' && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => handleToggleUser(u)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50"
                            >
                              {u.isActive ? 'Disable' : 'Enable'}
                            </button>
                            <button
                              onClick={() => handleRemoveUser(u)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 font-bold text-rose-600 hover:bg-rose-50"
                              title={`Remove ${u.role}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Remove
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: Restaurant Hours & Payment Settings */}
      {tab === 'settings' && detail?.restaurant && (
        <RestaurantSettingsForm
          key={`${detail.restaurant.restaurantId}-${detail.restaurant.updatedAt || ''}`}
          restaurant={detail.restaurant}
          settings={detail.settings}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ['admin-rest-detail', effectiveRestId] });
            queryClient.invalidateQueries({ queryKey: ['admin-restaurants'] });
            showToast('Restaurant profile, hours & payment settings saved!');
          }}
          onError={showToast}
        />
      )}

      {previewQr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-left">
                <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                  Table / Room QR Poster
                </p>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  {detail?.restaurant.name || previewQr.restaurantId} · {previewQr.targetLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewQr(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="inline-block rounded-2xl border border-slate-200 bg-white p-3 shadow-inner">
              <img
                src={previewQr.qrDataUrl}
                alt={`Printable QR for ${previewQr.targetLabel}`}
                className="mx-auto h-64 w-64"
              />
            </div>

            <p className="break-all rounded-xl bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200">
              {previewQr.fullUrl || `${activeQrBaseUrl}${previewQr.targetUrl}`}
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  const link = previewQr.fullUrl || `${activeQrBaseUrl}${previewQr.targetUrl}`;
                  try {
                    await navigator.clipboard.writeText(link);
                    setCopiedQrLink(true);
                    setTimeout(() => setCopiedQrLink(false), 1800);
                  } catch {
                    // ignore insecure clipboard error
                  }
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                {copiedQrLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedQrLink ? 'Copied' : 'Copy Link'}
              </button>
              <a
                href={previewQr.qrDataUrl}
                download={`${previewQr.restaurantId}-${previewQr.targetId}-QR.png`}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2.5 text-xs font-bold text-white hover:bg-orange-700"
              >
                <Download className="h-3.5 w-3.5" /> Save PNG
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
