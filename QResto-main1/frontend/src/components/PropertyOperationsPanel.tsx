import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  BedDouble,
  Bell,
  Check,
  ChefHat,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Maximize2,
  ImagePlus,
  KeyRound,
  Loader2,
  Plus,
  QrCode,
  RefreshCw,
  Settings,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { PasswordInput } from './PasswordInput';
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
import { AvailabilityBadge, OrderStatusBadge } from './StatusBadge';
import { api, getErrorMessage, resolveMediaUrl } from '../lib/api';
import type {
  AssistanceRequest,
  Category,
  Dish,
  Order,
  OrderStatus,
  PaymentRecord,
  QrCodeItem,
  QrNetworkInfo,
  Restaurant,
  RestaurantSettings,
  ReviewItem,
  RoomItem,
  TableItem,
} from '../types';

export interface PropertyDetailResponse {
  restaurant: Restaurant;
  settings: RestaurantSettings | null;
  categories: Category[];
  tables: TableItem[];
  rooms: RoomItem[];
}

interface ScopedUserRow {
  userId: string;
  loginId?: string | null;
  name: string;
  email: string;
  role: 'DEVELOPER' | 'MANAGER' | 'CHEF' | 'CUSTOMER';
  restaurantId: string | null;
  phone: string;
  isActive: boolean;
  approvalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
}

const CHART_COLORS = ['#4f46e5', '#f97316', '#10b981', '#0ea5e9', '#f59e0b', '#ef4444'];

function PropertySettingsEditor({
  restaurant,
  settings,
  actorRole,
  onSaved,
  onError,
}: {
  restaurant: Restaurant;
  settings: RestaurantSettings | null;
  actorRole: 'DEVELOPER' | 'MANAGER';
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
  const [razorpayEnabled, setRazorpayEnabled] = useState(settings?.razorpayEnabled ?? true);
  const [razorpayKeyId, setRazorpayKeyId] = useState(settings?.razorpayKeyId || '');
  const [razorpaySecret, setRazorpaySecret] = useState('');
  const [upiId, setUpiId] = useState(settings?.upiId || '');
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
        razorpayEnabled,
        razorpayKeyId: razorpayKeyId.trim(),
        razorpayKeySecret: razorpaySecret.trim() || undefined,
        upiId: upiId.trim(),
        cashEnabled,
        taxRate: Number(taxRate) || 0,
        serviceChargeRate: Number(serviceChargeRate) || 0,
        autoAcceptOrders,
      });
      onSaved();
    } catch (err) {
      onError(getErrorMessage(err, 'Failed to save property settings.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid gap-6 rounded-2xl bg-white p-6 shadow-xs ring-1 ring-slate-200 lg:grid-cols-2"
    >
      <div className="space-y-4">
        <h3 className="font-display text-base font-bold text-slate-900">
          Property Profile &amp; Operating Hours
          {actorRole === 'DEVELOPER' ? ` (${restaurant.restaurantId})` : ''}
        </h3>
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">Property Name</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">Description</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Phone</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Address</label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 items-end">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Opening Time</label>
            <input
              type="time"
              value={openTime}
              onChange={(e) => setOpenTime(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Closing Time</label>
            <input
              type="time"
              value={closeTime}
              onChange={(e) => setCloseTime(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={isOpen}
              onChange={(e) => setIsOpen(e.target.checked)}
              className="h-4 w-4 rounded text-emerald-600"
            />
            Accepting Orders
          </label>
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="font-display text-base font-bold text-slate-900">
          Taxes, Service Charge & Payment Methods
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={razorpayEnabled}
              onChange={(e) => setRazorpayEnabled(e.target.checked)}
              className="h-4 w-4 rounded text-indigo-600"
            />
            Razorpay Online Enabled
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={cashEnabled}
              onChange={(e) => setCashEnabled(e.target.checked)}
              className="h-4 w-4 rounded text-emerald-600"
            />
            Cash / Pay at Desk
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Tax / GST (%)</label>
            <input
              type="number"
              min="0"
              max="40"
              step="0.5"
              value={taxRate}
              onChange={(e) => setTaxRate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Service Charge (%)</label>
            <input
              type="number"
              min="0"
              max="40"
              step="0.5"
              value={serviceChargeRate}
              onChange={(e) => setServiceChargeRate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Razorpay Key ID</label>
            <input
              value={razorpayKeyId}
              onChange={(e) => setRazorpayKeyId(e.target.value)}
              placeholder="rzp_test_..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              Razorpay Key Secret (optional)
            </label>
            <input
              type="password"
              value={razorpaySecret}
              onChange={(e) => setRazorpaySecret(e.target.value)}
              placeholder="Leave blank to keep existing"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">
            Merchant UPI ID (GPay / Paytm / PhonePe)
          </label>
          <input
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder="e.g. myhotel@okicici"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono outline-none focus:border-indigo-500"
          />
        </div>
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={autoAcceptOrders}
            onChange={(e) => setAutoAcceptOrders(e.target.checked)}
            className="h-4 w-4 rounded text-indigo-600"
          />
          Auto-accept incoming QR orders in Kitchen
        </label>
      </div>

      <div className="lg:col-span-2 flex justify-end border-t border-slate-100 pt-4">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-6 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
        >
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Save Property Profile & Settings
        </button>
      </div>
    </form>
  );
}

export function PropertyOperationsPanel({
  restaurantId,
  actorRole,
  onPropertyUpdated,
  onToast,
}: {
  restaurantId: string;
  actorRole: 'DEVELOPER' | 'MANAGER';
  onPropertyUpdated?: () => void;
  onToast: (msg: string) => void;
}) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<
    'overview' | 'orders' | 'menu' | 'locations' | 'payments' | 'team' | 'settings'
  >('overview');

  // Menu form state
  const [catName, setCatName] = useState('');
  const [dishName, setDishName] = useState('');
  const [dishCategoryId, setDishCategoryId] = useState('');
  const [dishPrice, setDishPrice] = useState('180');
  const [dishPrep, setDishPrep] = useState('15');
  const [dishStock, setDishStock] = useState('40');
  const [dishDesc, setDishDesc] = useState('');
  const [dishImg, setDishImg] = useState('');
  const [dishVeg, setDishVeg] = useState(true);
  const [dishSpecial, setDishSpecial] = useState(false);
  const [uploadingDishImg, setUploadingDishImg] = useState(false);

  // Table / Room forms
  const [tableNum, setTableNum] = useState('');
  const [tableLabel, setTableLabel] = useState('');
  const [tableCap, setTableCap] = useState('4');
  const [tableZone, setTableZone] = useState('Main Dining');
  const [roomNum, setRoomNum] = useState('');
  const [roomLabel, setRoomLabel] = useState('');
  const [roomFloor, setRoomFloor] = useState('1st Floor');
  const [roomBlock, setRoomBlock] = useState('Block A');
  const [generatingQr, setGeneratingQr] = useState(false);
  const [previewQr, setPreviewQr] = useState<QrCodeItem | null>(null);
  const [copiedQrLink, setCopiedQrLink] = useState(false);
  const [tunnelBusy, setTunnelBusy] = useState(false);
  const [savingPublicUrl, setSavingPublicUrl] = useState(false);
  const [qrBaseUrlDraft, setQrBaseUrlDraft] = useState<string | null>(null);

  // Chef creation & request management
  const [chefName, setChefName] = useState('');
  const [chefEmail, setChefEmail] = useState('');
  const [chefPassword, setChefPassword] = useState('');
  const [chefPhone, setChefPhone] = useState('');
  const [showChefCredPassword, setShowChefCredPassword] = useState(false);
  const [showResetChefPassword, setShowResetChefPassword] = useState(false);
  const [createdChefCreds, setCreatedChefCreds] = useState<{
    name: string;
    email: string;
    password: string;
  } | null>(null);
  const [resettingChefId, setResettingChefId] = useState<string | null>(null);
  const [resetChefPassword, setResetChefPassword] = useState('');
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const { data: detail, isLoading: detailLoading } = useQuery<PropertyDetailResponse>({
    queryKey: ['prop-detail', restaurantId],
    enabled: Boolean(restaurantId),
    queryFn: async () => {
      const res = await api.get(`/restaurants/${restaurantId}`);
      return res.data;
    },
  });

  const { data: salesData } = useQuery({
    queryKey: ['prop-sales', restaurantId],
    enabled: Boolean(restaurantId),
    queryFn: async () => {
      const res = await api.get(`/analytics/sales?restaurantId=${restaurantId}`);
      return res.data;
    },
  });

  const { data: menuAnalytics } = useQuery({
    queryKey: ['prop-menu-analytics', restaurantId],
    enabled: Boolean(restaurantId),
    queryFn: async () => {
      const res = await api.get(`/analytics/menu?restaurantId=${restaurantId}`);
      return res.data;
    },
  });

  const { data: menuData } = useQuery<{ categories: Category[]; dishes: Dish[] }>({
    queryKey: ['prop-menu', restaurantId],
    enabled: Boolean(restaurantId),
    queryFn: async () => {
      const res = await api.get(`/menu/${restaurantId}`);
      return { categories: res.data.categories, dishes: res.data.dishes };
    },
  });

  const { data: orders = [] } = useQuery<Order[]>({
    queryKey: ['prop-orders', restaurantId],
    enabled: Boolean(restaurantId),
    refetchInterval: 5000,
    queryFn: async () => {
      const res = await api.get(`/orders/restaurant/${restaurantId}`);
      return res.data.orders;
    },
  });

  const { data: assistanceRequests = [] } = useQuery<AssistanceRequest[]>({
    queryKey: ['prop-assistance', restaurantId],
    enabled: Boolean(restaurantId),
    refetchInterval: 6000,
    queryFn: async () => {
      const res = await api.get(`/assistance/restaurant/${restaurantId}`);
      return res.data.requests;
    },
  });

  const { data: qrBundle } = useQuery<{ qrCodes: QrCodeItem[]; networkInfo?: QrNetworkInfo }>({
    queryKey: ['prop-qr', restaurantId],
    enabled: Boolean(restaurantId),
    refetchInterval: (q) => (q.state.data?.networkInfo?.tunnel?.status === 'starting' ? 2500 : false),
    queryFn: async () => {
      const res = await api.get(`/qr/restaurant/${restaurantId}`);
      return { qrCodes: res.data.qrCodes || [], networkInfo: res.data.networkInfo };
    },
  });
  const qrCodes = qrBundle?.qrCodes || [];
  const qrNetworkInfo = qrBundle?.networkInfo;

  const { data: payments = [] } = useQuery<PaymentRecord[]>({
    queryKey: ['prop-payments', restaurantId],
    enabled: Boolean(restaurantId),
    queryFn: async () => {
      const res = await api.get(`/payments/restaurant/${restaurantId}`);
      return res.data.payments;
    },
  });

  const { data: reviews = [] } = useQuery<ReviewItem[]>({
    queryKey: ['prop-reviews', restaurantId],
    enabled: Boolean(restaurantId),
    queryFn: async () => {
      const res = await api.get(`/reviews/restaurant/${restaurantId}`);
      return res.data.reviews;
    },
  });

  const { data: scopedUsers = [] } = useQuery<ScopedUserRow[]>({
    queryKey: ['prop-users', restaurantId],
    enabled: Boolean(restaurantId),
    queryFn: async () => {
      const res = await api.get(`/auth/users?restaurantId=${restaurantId}`);
      return res.data.users;
    },
  });

  function refreshAll() {
    queryClient.invalidateQueries({ queryKey: ['prop-detail', restaurantId] });
    queryClient.invalidateQueries({ queryKey: ['prop-sales', restaurantId] });
    queryClient.invalidateQueries({ queryKey: ['prop-menu-analytics', restaurantId] });
    queryClient.invalidateQueries({ queryKey: ['prop-menu', restaurantId] });
    queryClient.invalidateQueries({ queryKey: ['prop-orders', restaurantId] });
    queryClient.invalidateQueries({ queryKey: ['prop-assistance', restaurantId] });
    queryClient.invalidateQueries({ queryKey: ['prop-qr', restaurantId] });
    queryClient.invalidateQueries({ queryKey: ['prop-payments', restaurantId] });
    queryClient.invalidateQueries({ queryKey: ['prop-users', restaurantId] });
    onPropertyUpdated?.();
  }

  async function handleOrderStatus(orderId: string, status: OrderStatus) {
    try {
      await api.put(`/orders/${orderId}/status`, { status });
      queryClient.invalidateQueries({ queryKey: ['prop-orders', restaurantId] });
      queryClient.invalidateQueries({ queryKey: ['prop-sales', restaurantId] });
      onToast(`Order ${orderId} updated to ${status.replace(/_/g, ' ')}`);
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to update order status.'));
    }
  }

  async function handleAssistanceStatus(requestId: string, status: 'ACKNOWLEDGED' | 'RESOLVED') {
    try {
      await api.put(`/assistance/${requestId}/status`, { status });
      queryClient.invalidateQueries({ queryKey: ['prop-assistance', restaurantId] });
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to update request.'));
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!catName.trim()) return;
    try {
      await api.post(`/restaurants/${restaurantId}/categories`, { name: catName.trim() });
      setCatName('');
      queryClient.invalidateQueries({ queryKey: ['prop-menu', restaurantId] });
      queryClient.invalidateQueries({ queryKey: ['prop-detail', restaurantId] });
      onToast('Category added!');
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to create category.'));
    }
  }

  async function handleDishImgUpload(file: File) {
    setUploadingDishImg(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api.post('/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setDishImg(res.data.url);
    } catch (err) {
      onToast(getErrorMessage(err, 'Image upload failed.'));
    } finally {
      setUploadingDishImg(false);
    }
  }

  async function handleCreateDish(e: React.FormEvent) {
    e.preventDefault();
    const catId = dishCategoryId || categories[0]?.categoryId;
    if (!catId) {
      onToast('Please create a category first.');
      return;
    }
    try {
      await api.post('/menu/dish', {
        restaurantId,
        categoryId: catId,
        name: dishName.trim(),
        description: dishDesc.trim(),
        price: Number(dishPrice) || 0,
        prepTimeMinutes: Number(dishPrep) || 15,
        stockQuantity: Number(dishStock) || 0,
        imageUrl: dishImg.trim(),
        isVeg: dishVeg,
        isSpecial: dishSpecial,
      });
      setDishName('');
      setDishDesc('');
      setDishImg('');
      queryClient.invalidateQueries({ queryKey: ['prop-menu', restaurantId] });
      onToast('Dish added to live menu!');
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to add dish.'));
    }
  }

  async function handleToggleDish(dish: Dish) {
    const next = dish.availability === 'UNAVAILABLE' ? 'AVAILABLE' : 'UNAVAILABLE';
    try {
      await api.put(`/menu/dish/${dish.dishId}/availability`, { availability: next });
      queryClient.invalidateQueries({ queryKey: ['prop-menu', restaurantId] });
      onToast(`${dish.name} marked ${next}`);
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to update dish.'));
    }
  }

  async function handleRestockDish(dish: Dish, delta: number) {
    const nextQty = Math.max(0, dish.stockQuantity + delta);
    try {
      await api.put(`/menu/dish/${dish.dishId}/availability`, {
        stockQuantity: nextQty,
        availability: nextQty === 0 ? 'UNAVAILABLE' : nextQty <= 5 ? 'LIMITED_STOCK' : 'AVAILABLE',
      });
      queryClient.invalidateQueries({ queryKey: ['prop-menu', restaurantId] });
      onToast(`${dish.name} stock set to ${nextQty}`);
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to restock.'));
    }
  }

  async function handleDeleteDish(dish: Dish) {
    try {
      await api.delete(`/menu/dish/${dish.dishId}`);
      queryClient.invalidateQueries({ queryKey: ['prop-menu', restaurantId] });
      onToast(`Removed ${dish.name}`);
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to delete dish.'));
    }
  }

  async function handleAddTable(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api.post(`/restaurants/${restaurantId}/tables`, {
        tableNumber: tableNum.trim(),
        label: tableLabel.trim() || `Table ${tableNum.trim()}`,
        capacity: Number(tableCap) || 4,
        zone: tableZone.trim() || 'Main Dining',
      });
      await api.post('/qr/generate', {
        restaurantId,
        targetType: 'TABLE',
        targetId: res.data.table.tableId,
        targetLabel: res.data.table.label,
        baseUrl: window.location.origin,
      });
      setTableNum('');
      setTableLabel('');
      queryClient.invalidateQueries({ queryKey: ['prop-detail', restaurantId] });
      queryClient.invalidateQueries({ queryKey: ['prop-qr', restaurantId] });
      onToast('Table & QR code created!');
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to create table.'));
    }
  }

  async function handleAddRoom(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api.post(`/restaurants/${restaurantId}/rooms`, {
        roomNumber: roomNum.trim(),
        label: roomLabel.trim() || `Room ${roomNum.trim()}`,
        floor: roomFloor.trim() || '1st Floor',
        hostelBlock: roomBlock.trim() || 'Block A',
      });
      await api.post('/qr/generate', {
        restaurantId,
        targetType: 'ROOM',
        targetId: res.data.room.roomId,
        targetLabel: res.data.room.label,
        baseUrl: window.location.origin,
      });
      setRoomNum('');
      setRoomLabel('');
      queryClient.invalidateQueries({ queryKey: ['prop-detail', restaurantId] });
      queryClient.invalidateQueries({ queryKey: ['prop-qr', restaurantId] });
      onToast('Room & QR code created!');
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to create room.'));
    }
  }

  async function handleGenerateAllQrs() {
    setGeneratingQr(true);
    try {
      const res = await api.post('/qr/generate-all', {
        restaurantId,
        baseUrl: window.location.origin,
      });
      queryClient.invalidateQueries({ queryKey: ['prop-qr', restaurantId] });
      onToast(`Generated ${res.data.count || 0} QR codes!`);
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to generate QR codes.'));
    } finally {
      setGeneratingQr(false);
    }
  }

  async function handleDeleteTable(tableId: string) {
    try {
      await api.delete(`/restaurants/${restaurantId}/tables/${tableId}`);
      queryClient.invalidateQueries({ queryKey: ['prop-detail', restaurantId] });
      queryClient.invalidateQueries({ queryKey: ['prop-qr', restaurantId] });
      onToast('Table removed.');
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to remove table.'));
    }
  }

  async function handleDeleteRoom(roomId: string) {
    try {
      await api.delete(`/restaurants/${restaurantId}/rooms/${roomId}`);
      queryClient.invalidateQueries({ queryKey: ['prop-detail', restaurantId] });
      queryClient.invalidateQueries({ queryKey: ['prop-qr', restaurantId] });
      onToast('Room removed.');
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to remove room.'));
    }
  }

  async function handlePaymentStatus(paymentId: string, status: 'PAID' | 'REFUNDED' | 'FAILED') {
    try {
      await api.put(`/payments/${paymentId}/status`, { status });
      queryClient.invalidateQueries({ queryKey: ['prop-payments', restaurantId] });
      queryClient.invalidateQueries({ queryKey: ['prop-orders', restaurantId] });
      queryClient.invalidateQueries({ queryKey: ['prop-sales', restaurantId] });
      onToast(`Payment ${paymentId} marked ${status}`);
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to update payment.'));
    }
  }

  async function handleCreateChef(e: React.FormEvent) {
    e.preventDefault();
    try {
      const createdName = chefName.trim();
      const createdEmail = chefEmail.trim().toLowerCase();
      const createdPassword = chefPassword;
      await api.post('/auth/chefs', {
        name: createdName,
        email: createdEmail,
        password: createdPassword,
        restaurantId,
        phone: chefPhone.trim(),
      });
      setCreatedChefCreds({
        name: createdName,
        email: createdEmail,
        password: createdPassword,
      });
      setChefName('');
      setChefEmail('');
      setChefPassword('');
      setChefPhone('');
      queryClient.invalidateQueries({ queryKey: ['prop-users', restaurantId] });
      onToast(`Chef ${createdName} created! Share their email & password so they can sign in.`);
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to create Chef account.'));
    }
  }

  async function handleChefDecision(u: ScopedUserRow, decision: 'APPROVE' | 'REJECT') {
    setProcessingRequestId(u.userId);
    try {
      await api.patch(`/auth/chefs/${u.userId}/decision`, { decision });
      queryClient.invalidateQueries({ queryKey: ['prop-users', restaurantId] });
      onToast(
        decision === 'APPROVE'
          ? `Accepted Chef request from ${u.name}. They can now sign in.`
          : `Declined Chef request from ${u.name}.`
      );
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to process Chef request.'));
    } finally {
      setProcessingRequestId(null);
    }
  }

  async function handleResetChefPassword(u: ScopedUserRow) {
    if (resetChefPassword.trim().length < 6) {
      onToast('New password must be at least 6 characters.');
      return;
    }
    try {
      await api.patch(`/auth/chefs/${u.userId}/password`, {
        newPassword: resetChefPassword,
      });
      setCreatedChefCreds({
        name: u.name,
        email: u.email,
        password: resetChefPassword,
      });
      setResettingChefId(null);
      setResetChefPassword('');
      onToast(`Updated password for Chef ${u.name}.`);
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to update Chef password.'));
    }
  }

  async function handleToggleUserStatus(u: ScopedUserRow) {
    try {
      await api.patch(`/auth/users/${u.userId}/status`, { isActive: !u.isActive });
      queryClient.invalidateQueries({ queryKey: ['prop-users', restaurantId] });
      onToast(`${u.name} ${!u.isActive ? 'activated' : 'disabled'}.`);
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to update user status.'));
    }
  }

  async function handleDeleteUser(u: ScopedUserRow) {
    try {
      await api.delete(`/auth/users/${u.userId}`);
      setConfirmDeleteId(null);
      queryClient.invalidateQueries({ queryKey: ['prop-users', restaurantId] });
      onToast(`Removed ${u.name}.`);
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to remove user.'));
    }
  }


  async function handleTogglePublicTunnel(enable: boolean) {
    setTunnelBusy(true);
    try {
      const res = await api.post(enable ? '/qr/tunnel/start' : '/qr/tunnel/stop');
      const tunnelUrl: string | null = res.data.tunnel?.publicUrl || null;
      if (enable && tunnelUrl) {
        setQrBaseUrlDraft(tunnelUrl);
        await api.post('/qr/generate-all', { restaurantId, baseUrl: tunnelUrl });
        onToast(`Worldwide QR active on ${tunnelUrl}!`);
      } else if (!enable) {
        setQrBaseUrlDraft(null);
        onToast('Public internet tunnel stopped.');
      } else if (res.data.tunnel?.error) {
        onToast(`Tunnel error: ${res.data.tunnel.error}`);
      }
      queryClient.invalidateQueries({ queryKey: ['prop-qr', restaurantId] });
    } catch (err) {
      onToast(getErrorMessage(err, 'Could not change public tunnel state.'));
    } finally {
      setTunnelBusy(false);
    }
  }

  async function handleSaveCustomPublicUrl(clear = false) {
    setSavingPublicUrl(true);
    try {
      const target = clear ? '' : (qrBaseUrlDraft ?? qrNetworkInfo?.recommendedBaseUrl ?? '').trim();
      const res = await api.put('/qr/public-base-url', { baseUrl: target });
      const recUrl = res.data.networkInfo?.recommendedBaseUrl;
      await api.post('/qr/generate-all', { restaurantId, baseUrl: recUrl });
      setQrBaseUrlDraft(clear ? null : recUrl);
      queryClient.invalidateQueries({ queryKey: ['prop-qr', restaurantId] });
      onToast(clear ? 'Cleared custom URL.' : `QR codes updated to ${recUrl}`);
    } catch (err) {
      onToast(getErrorMessage(err, 'Failed to save custom QR public URL.'));
    } finally {
      setSavingPublicUrl(false);
    }
  }

  if (detailLoading || !detail) {
    return (
      <div className="rounded-2xl bg-white p-10 text-center text-sm text-slate-500 ring-1 ring-slate-200">
        Loading property workspace...
      </div>
    );
  }

  const dishes = menuData?.dishes || [];
  const categories = menuData?.categories || detail.categories || [];
  const activeOrders = orders.filter((o) => !['SERVED', 'CANCELLED'].includes(o.status));
  const openRequests = assistanceRequests.filter((r) => r.status !== 'RESOLVED');
  const summary = salesData?.summary || {
    totalOrders: 0,
    totalRevenue: 0,
    paidRevenue: 0,
    todayRevenue: 0,
    avgOrderValue: 0,
  };
  const pendingChefRequests = scopedUsers.filter(
    (u) => u.role === 'CHEF' && u.approvalStatus === 'PENDING'
  );
  const visibleTeam = scopedUsers.filter(
    (u) => (u.role === 'CHEF' && u.approvalStatus !== 'PENDING') || u.role === 'CUSTOMER'
  );

  const tabs = [
    { id: 'overview' as const, label: 'Analytics & KPIs', icon: BarChart3 },
    {
      id: 'orders' as const,
      label: `Live Orders & Requests (${activeOrders.length + openRequests.length})`,
      icon: ShoppingBag,
    },
    { id: 'menu' as const, label: `Menu & Stock (${dishes.length})`, icon: Utensils },
    {
      id: 'locations' as const,
      label: `Tables, Rooms & QRs (${qrCodes.length})`,
      icon: QrCode,
    },
    { id: 'payments' as const, label: `Payments & Reviews`, icon: CreditCard },
    {
      id: 'team' as const,
      label:
        pendingChefRequests.length > 0
          ? `Chefs & Requests (${pendingChefRequests.length} Pending)`
          : `Chefs & Guests (${visibleTeam.length})`,
      icon: Users,
    },
    { id: 'settings' as const, label: 'Site Profile & Settings', icon: Settings },
  ];

  const defaultMenuTarget =
    detail.tables[0]?.tableId || detail.rooms[0]?.roomId || 'TABLE01';

  return (
    <div className="space-y-5">
      {/* Property Quick Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white px-5 py-3.5 shadow-xs ring-1 ring-slate-200">
        <div className="flex flex-wrap items-center gap-2.5">
          {actorRole === 'DEVELOPER' && (
            <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold font-mono text-white">
              {detail.restaurant.restaurantId}
            </span>
          )}
          <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 ring-1 ring-indigo-200">
            {detail.restaurant.type}
          </span>
          <span className="text-sm font-bold text-slate-900">{detail.restaurant.name}</span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              detail.restaurant.isOpen
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-rose-100 text-rose-700'
            }`}
          >
            {detail.restaurant.isOpen ? 'Open for Orders' : 'Closed'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/menu/${restaurantId}/${defaultMenuTarget}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="h-3.5 w-3.5 text-orange-600" />
            Open Public QR Menu
          </Link>
          <button
            type="button"
            onClick={refreshAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ANALYTICS & KPIs */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <p className="text-[11px] font-bold uppercase text-slate-500">Total Revenue</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                ₹{summary.totalRevenue.toFixed(2)}
              </p>
            </div>
            <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <p className="text-[11px] font-bold uppercase text-slate-500">Paid Settled</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-emerald-700">
                ₹{summary.paidRevenue.toFixed(2)}
              </p>
            </div>
            <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <p className="text-[11px] font-bold uppercase text-slate-500">Today Revenue</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-indigo-700">
                ₹{summary.todayRevenue.toFixed(2)}
              </p>
            </div>
            <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <p className="text-[11px] font-bold uppercase text-slate-500">Total Orders</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                {summary.totalOrders}
              </p>
            </div>
            <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <p className="text-[11px] font-bold uppercase text-slate-500">Avg Order Value</p>
              <p className="mt-1 font-display text-2xl font-extrabold text-orange-600">
                ₹{summary.avgOrderValue.toFixed(2)}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 rounded-2xl bg-white p-5 ring-1 ring-slate-200">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Daily Revenue & Order Volume
              </h3>
              <div className="mt-4 h-64">
                {(salesData?.dailyRevenue || []).length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    No order revenue recorded yet for this property.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={salesData.dailyRevenue}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="revenue" fill="#4f46e5" radius={[6, 6, 0, 0]} name="Revenue (₹)" />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
              <h3 className="font-display text-sm font-bold text-slate-900">Payment Mix</h3>
              <div className="mt-4 h-64">
                {(salesData?.paymentMethods || []).length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    No transactions yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={salesData.paymentMethods}
                        dataKey="revenue"
                        nameKey="method"
                        cx="50%"
                        cy="50%"
                        outerRadius={75}
                        label
                      >
                        {(salesData.paymentMethods || []).map((_: any, idx: number) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <h3 className="font-display text-sm font-bold text-slate-900">Top Selling Dishes</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(menuAnalytics?.topDishes || []).length === 0 ? (
                <p className="text-xs text-slate-400">No dish sales recorded yet.</p>
              ) : (
                menuAnalytics.topDishes.map((d: any) => (
                  <div
                    key={d.dishId || d.dishName}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900">{d.dishName}</p>
                      <p className="text-[11px] text-slate-500">{d.totalQuantity} sold</p>
                    </div>
                    <span className="font-extrabold text-indigo-700">₹{d.totalRevenue.toFixed(0)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LIVE ORDERS & ASSISTANCE */}
      {tab === 'orders' && (
        <div className="space-y-5">
          {openRequests.length > 0 && (
            <div className="rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200 space-y-2">
              <p className="flex items-center gap-2 text-xs font-extrabold uppercase text-amber-800">
                <Bell className="h-4 w-4" /> Guest / Room Assistance Alerts ({openRequests.length})
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {openRequests.map((req) => (
                  <div
                    key={req.requestId}
                    className="flex items-center justify-between rounded-xl bg-white p-3 ring-1 ring-amber-200/80 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        {req.tableOrRoomId} • {req.requestType.replace(/_/g, ' ')}
                      </p>
                      {req.message && <p className="text-slate-600">{req.message}</p>}
                    </div>
                    <div className="flex gap-1.5">
                      {req.status === 'OPEN' && (
                        <button
                          onClick={() => handleAssistanceStatus(req.requestId, 'ACKNOWLEDGED')}
                          className="rounded-lg bg-amber-100 px-2.5 py-1 font-bold text-amber-800 hover:bg-amber-200"
                        >
                          Accept Request
                        </button>
                      )}
                      <button
                        onClick={() => handleAssistanceStatus(req.requestId, 'RESOLVED')}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700"
                      >
                        Mark Resolved
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {orders.length === 0 ? (
              <div className="md:col-span-2 rounded-2xl bg-white p-10 text-center text-sm text-slate-400 ring-1 ring-slate-200">
                No orders yet for this property.
              </div>
            ) : (
              orders.map((ord) => (
                <div
                  key={ord.orderId}
                  className="rounded-2xl bg-white p-4 ring-1 ring-slate-200 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-slate-900">
                          {ord.orderId}
                        </span>
                        <OrderStatusBadge status={ord.status} />
                      </div>
                      <p className="mt-1 text-xs font-semibold text-slate-700">
                        {ord.locationLabel} ({ord.locationType}) · {ord.customerName}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-extrabold text-slate-900">
                        ₹{ord.totalAmount.toFixed(2)}
                      </p>
                      <p className="text-[11px] font-bold text-slate-500">
                        {ord.paymentMethod} · {ord.paymentStatus}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 p-2.5 space-y-1 text-xs">
                    {ord.items.map((it, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>
                          {it.quantity}× {it.dishName}
                        </span>
                        <span className="font-semibold">₹{it.lineTotal.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>

                  {ord.notes && (
                    <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                      Note: {ord.notes}
                    </p>
                  )}

                  {!['SERVED', 'CANCELLED'].includes(ord.status) && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {ord.status === 'ORDER_PLACED' && (
                        <button
                          onClick={() => handleOrderStatus(ord.orderId, 'ACCEPTED')}
                          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700"
                        >
                          Accept
                        </button>
                      )}
                      {['ORDER_PLACED', 'ACCEPTED'].includes(ord.status) && (
                        <button
                          onClick={() => handleOrderStatus(ord.orderId, 'PREPARING')}
                          className="rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700"
                        >
                          Start Preparing
                        </button>
                      )}
                      {ord.status === 'PREPARING' && (
                        <button
                          onClick={() => handleOrderStatus(ord.orderId, 'READY_TO_SERVE')}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          Ready to Serve
                        </button>
                      )}
                      {ord.status === 'READY_TO_SERVE' && (
                        <button
                          onClick={() => handleOrderStatus(ord.orderId, 'SERVED')}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                        >
                          Mark Served
                        </button>
                      )}
                      <button
                        onClick={() => handleOrderStatus(ord.orderId, 'CANCELLED')}
                        className="rounded-lg border border-rose-200 px-3 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: MENU & STOCK */}
      {tab === 'menu' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4">
            <form
              onSubmit={handleCreateCategory}
              className="rounded-2xl bg-white p-4 ring-1 ring-slate-200 space-y-3 text-xs"
            >
              <h3 className="font-display text-sm font-bold text-slate-900">Add Menu Category</h3>
              <div className="flex gap-2">
                <input
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="e.g. Room Combos"
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-slate-900 px-3.5 py-2 font-bold text-white hover:bg-slate-800"
                >
                  Add
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((c) => (
                  <span
                    key={c.categoryId}
                    className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                  >
                    {c.name}
                  </span>
                ))}
              </div>
            </form>

            <form
              onSubmit={handleCreateDish}
              className="rounded-2xl bg-white p-4 ring-1 ring-slate-200 space-y-3 text-xs"
            >
              <h3 className="font-display text-sm font-bold text-slate-900">Add New Dish</h3>
              <input
                required
                value={dishName}
                onChange={(e) => setDishName(e.target.value)}
                placeholder="Dish name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-indigo-500"
              />
              <select
                value={dishCategoryId || categories[0]?.categoryId || ''}
                onChange={(e) => setDishCategoryId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
              >
                {categories.map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>
                    {c.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={dishPrice}
                    onChange={(e) => setDishPrice(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">Prep (min)</label>
                  <input
                    type="number"
                    min="1"
                    value={dishPrep}
                    onChange={(e) => setDishPrep(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold text-slate-500">Stock</label>
                  <input
                    type="number"
                    min="0"
                    value={dishStock}
                    onChange={(e) => setDishStock(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2"
                  />
                </div>
              </div>
              <textarea
                rows={2}
                value={dishDesc}
                onChange={(e) => setDishDesc(e.target.value)}
                placeholder="Short description..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2"
              />
              <div className="flex gap-2">
                <input
                  value={dishImg}
                  onChange={(e) => setDishImg(e.target.value)}
                  placeholder="Image URL or upload"
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2"
                />
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 font-bold text-slate-700 hover:bg-slate-50">
                  <ImagePlus className="h-3.5 w-3.5" />
                  {uploadingDishImg ? '...' : 'Upload'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleDishImgUpload(f);
                    }}
                  />
                </label>
              </div>
              <div className="flex gap-4">
                <label className="flex items-center gap-1.5 font-semibold">
                  <input
                    type="checkbox"
                    checked={dishVeg}
                    onChange={(e) => setDishVeg(e.target.checked)}
                  />
                  Vegetarian
                </label>
                <label className="flex items-center gap-1.5 font-semibold">
                  <input
                    type="checkbox"
                    checked={dishSpecial}
                    onChange={(e) => setDishSpecial(e.target.checked)}
                  />
                  Chef Special
                </label>
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-orange-600 py-2.5 font-bold text-white hover:bg-orange-700"
              >
                <Plus className="mr-1 inline h-3.5 w-3.5" />
                Add Dish to Menu
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 space-y-3">
            {dishes.map((d) => (
              <div
                key={d.dishId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-200"
              >
                <div className="flex items-center gap-3">
                  {d.imageUrl ? (
                    <img
                      src={resolveMediaUrl(d.imageUrl)}
                      alt={d.name}
                      className="h-14 w-14 rounded-xl object-cover ring-1 ring-slate-200"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                      <Utensils className="h-5 w-5" />
                    </div>
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] font-bold text-slate-400">
                        {d.dishId}
                      </span>
                      <span className="text-sm font-bold text-slate-900">{d.name}</span>
                      <AvailabilityBadge availability={d.availability} />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {d.categoryName} · ₹{d.price} · {d.prepTimeMinutes}m · Stock:{' '}
                      <strong className="text-slate-900">{d.stockQuantity}</strong>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    onClick={() => handleRestockDish(d, 10)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold text-slate-700 hover:bg-slate-50"
                  >
                    +10 Stock
                  </button>
                  <button
                    onClick={() => handleToggleDish(d)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold text-slate-700 hover:bg-slate-50"
                  >
                    {d.availability === 'UNAVAILABLE' ? 'Enable' : 'Mark Out'}
                  </button>
                  <button
                    onClick={() => handleDeleteDish(d)}
                    className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                    title="Delete dish"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: TABLES, ROOMS & QR CODES */}
      {tab === 'locations' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <form
              onSubmit={handleAddTable}
              className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 space-y-3 text-xs"
            >
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                <Utensils className="h-4 w-4 text-orange-600" /> Add Dining Table + QR
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  value={tableNum}
                  onChange={(e) => setTableNum(e.target.value)}
                  placeholder="Number (e.g. 07)"
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  value={tableLabel}
                  onChange={(e) => setTableLabel(e.target.value)}
                  placeholder="Label (e.g. Table 07)"
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="number"
                  min="1"
                  value={tableCap}
                  onChange={(e) => setTableCap(e.target.value)}
                  placeholder="Seats"
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  value={tableZone}
                  onChange={(e) => setTableZone(e.target.value)}
                  placeholder="Zone (e.g. Garden)"
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-slate-900 py-2.5 font-bold text-white hover:bg-slate-800"
              >
                Add Table & Generate QR
              </button>
              <div className="space-y-1.5 pt-2">
                {detail.tables.map((t) => (
                  <div
                    key={t.tableId}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2"
                  >
                    <span>
                      <strong>{t.label}</strong> ({t.zone}, {t.capacity} seats)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteTable(t.tableId)}
                      className="text-rose-600 hover:underline font-bold"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </form>

            <form
              onSubmit={handleAddRoom}
              className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 space-y-3 text-xs"
            >
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                <BedDouble className="h-4 w-4 text-indigo-600" /> Add Hotel / Hostel Room + QR
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  required
                  value={roomNum}
                  onChange={(e) => setRoomNum(e.target.value)}
                  placeholder="Room # (e.g. 204)"
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  value={roomLabel}
                  onChange={(e) => setRoomLabel(e.target.value)}
                  placeholder="Label (e.g. Suite 204)"
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  value={roomFloor}
                  onChange={(e) => setRoomFloor(e.target.value)}
                  placeholder="Floor"
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  value={roomBlock}
                  onChange={(e) => setRoomBlock(e.target.value)}
                  placeholder="Wing / Block"
                  className="rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-indigo-600 py-2.5 font-bold text-white hover:bg-indigo-700"
              >
                Add Room & Generate QR
              </button>
              <div className="space-y-1.5 pt-2">
                {detail.rooms.map((r) => (
                  <div
                    key={r.roomId}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2"
                  >
                    <span>
                      <strong>{r.label}</strong> ({r.hostelBlock} · {r.floor})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteRoom(r.roomId)}
                      className="text-rose-600 hover:underline font-bold"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </form>
          </div>

          <div className="rounded-2xl bg-slate-50 p-5 ring-1 ring-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                  <Globe className="h-4 w-4 text-indigo-600" />
                  Live QR Network URL
                  {qrNetworkInfo?.isPublicInternetReachable ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      Worldwide 4G/5G Active
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      Local / LAN Mode
                    </span>
                  )}
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  QR base: <span className="font-mono font-bold">{qrNetworkInfo?.recommendedBaseUrl || window.location.origin}</span>
                </p>
                {qrNetworkInfo?.tunnel?.status === 'error' && qrNetworkInfo.tunnel.error && (
                  <p className="mt-1 text-[11px] font-semibold text-rose-600">
                    Tunnel notice: {qrNetworkInfo.tunnel.error}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {actorRole === 'DEVELOPER' && (
                  qrNetworkInfo?.tunnel?.status === 'active' ? (
                    <button
                      type="button"
                      disabled={tunnelBusy}
                      onClick={() => handleTogglePublicTunnel(false)}
                      className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {tunnelBusy ? 'Stopping...' : 'Stop Public Link'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={tunnelBusy || qrNetworkInfo?.tunnel?.status === 'starting'}
                      onClick={() => handleTogglePublicTunnel(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Globe className="h-3.5 w-3.5" />
                      {tunnelBusy || qrNetworkInfo?.tunnel?.status === 'starting'
                        ? 'Starting Public Link...'
                        : 'Go Live on Any Network (4G/5G)'}
                    </button>
                  )
                )}
                <button
                  type="button"
                  disabled={generatingQr}
                  onClick={handleGenerateAllQrs}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {generatingQr ? 'Generating...' : 'Regenerate All QRs'}
                </button>
              </div>
            </div>

            {actorRole === 'DEVELOPER' && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  value={qrBaseUrlDraft ?? qrNetworkInfo?.recommendedBaseUrl ?? window.location.origin}
                  onChange={(e) => setQrBaseUrlDraft(e.target.value)}
                  placeholder="https://your-public-domain.com"
                  className="flex-1 min-w-[220px] rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500"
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
            )}
          </div>

          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Generated QR Codes ({qrCodes.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Preview, print, or download table/room QR codes pointing to this property&apos;s live menu.
                </p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {qrCodes.map((qr) => (
                <div
                  key={qr.qrId}
                  className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center"
                >
                  <img
                    src={qr.qrDataUrl}
                    alt={qr.targetLabel}
                    className="h-32 w-32 rounded-xl bg-white p-2 shadow-xs"
                  />
                  <p className="mt-2.5 text-xs font-bold text-slate-900">{qr.targetLabel}</p>
                  <p className="break-all text-[10px] font-mono text-slate-500">{qr.fullUrl || qr.targetUrl}</p>
                  <p className="mt-1 text-[10px] font-semibold text-indigo-700">
                    {qr.scanCount} scans
                  </p>
                  <div className="mt-3 flex w-full gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewQr(qr)}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Maximize2 className="h-3 w-3" /> Scan
                    </button>
                    <a
                      href={qr.qrDataUrl}
                      download={`${qr.restaurantId}-${qr.targetId}.png`}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                    >
                      <Download className="h-3 w-3" /> PNG
                    </a>
                    <Link
                      to={qr.targetUrl}
                      className="flex flex-1 items-center justify-center rounded-lg bg-orange-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-orange-700"
                    >
                      Open
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PAYMENTS & REVIEWS */}
      {tab === 'payments' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Property Payments & Settlements ({payments.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Guest / Location</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.paymentId}>
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">{p.orderId}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{p.customerName}</p>
                        <p className="text-[11px] text-slate-500">{p.locationLabel}</p>
                      </td>
                      <td className="px-4 py-3 font-bold">{p.method}</td>
                      <td className="px-4 py-3 font-extrabold">₹{p.amount.toFixed(2)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            p.status === 'PAID'
                              ? 'bg-emerald-100 text-emerald-700'
                              : p.status === 'REFUNDED'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5">
                        {p.status === 'PENDING' && (
                          <button
                            onClick={() => handlePaymentStatus(p.paymentId, 'PAID')}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700"
                          >
                            Mark Paid
                          </button>
                        )}
                        {p.status === 'PAID' && (
                          <button
                            onClick={() => handlePaymentStatus(p.paymentId, 'REFUNDED')}
                            className="rounded-lg border border-amber-200 px-2.5 py-1 font-bold text-amber-700 hover:bg-amber-50"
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

          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 space-y-3">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
              <Star className="h-4 w-4 text-amber-500" /> Guest Dish Reviews ({reviews.length})
            </h3>
            {reviews.length === 0 ? (
              <p className="text-xs text-slate-400">No guest reviews submitted yet.</p>
            ) : (
              reviews.map((rev) => (
                <div key={rev.reviewId} className="rounded-xl bg-slate-50 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{rev.customerName}</span>
                    <span className="font-bold text-amber-600">{rev.rating} ★</span>
                  </div>
                  {rev.dishName && (
                    <p className="text-[11px] font-semibold text-indigo-700">{rev.dishName}</p>
                  )}
                  <p className="text-slate-600">{rev.comment}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 6: CHEFS & GUESTS (STRICTLY THIS PROPERTY ONLY) */}
      {tab === 'team' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4">
            {actorRole === 'MANAGER' ? (
              <form
                onSubmit={handleCreateChef}
                className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 space-y-3 text-xs"
              >
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                  <ChefHat className="h-4 w-4 text-amber-600" /> Create Chef Login
                </h3>
                <p className="text-[11px] text-slate-500">
                  Create a Chef with their Name, Email, and Password. Share the email and password so they can sign in to {detail.restaurant.name}&apos;s kitchen.
                </p>
                <input
                  required
                  value={chefName}
                  onChange={(e) => setChefName(e.target.value)}
                  placeholder="Chef Full Name"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <input
                  type="email"
                  required
                  value={chefEmail}
                  onChange={(e) => setChefEmail(e.target.value)}
                  placeholder="Chef Email (e.g. chef@hotel.com)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                <PasswordInput
                  label="Initial Password (min 6 chars)"
                  required
                  minLength={6}
                  showStrengthMeter
                  generatorPrefix="Chef"
                  onGenerateSuggested={(suggested) => setChefPassword(suggested)}
                  value={chefPassword}
                  onChange={(e) => setChefPassword(e.target.value)}
                  placeholder="Enter or suggest password"
                />
                <input
                  value={chefPhone}
                  onChange={(e) => setChefPhone(e.target.value)}
                  placeholder="Phone (optional)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="w-full rounded-xl bg-amber-600 py-2.5 font-bold text-white hover:bg-amber-700"
                >
                  Create Chef &amp; Generate Login
                </button>

                {createdChefCreds && (
                  <div className="rounded-xl bg-emerald-50 p-3.5 text-xs text-emerald-900 ring-1 ring-emerald-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold flex items-center gap-1.5 text-emerald-950">
                        <KeyRound className="h-4 w-4 text-emerald-700" />
                        Credentials Review: {createdChefCreds.name}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowChefCredPassword(!showChefCredPassword)}
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                        >
                          {showChefCredPassword ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                          {showChefCredPassword ? 'Hide' : 'Review'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(
                              `Chef Login (${detail.restaurant.name})\nEmail: ${createdChefCreds.email}\nPassword: ${createdChefCreds.password}\nPortal: ${window.location.origin}/chef/login`
                            );
                            onToast('Chef email & password copied!');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                        >
                          <Copy className="h-3 w-3" /> Copy
                        </button>
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/85 p-2.5 font-mono text-[11px] space-y-1 ring-1 ring-emerald-200/60">
                      <p>
                        Email: <strong className="select-all text-slate-900">{createdChefCreds.email}</strong>
                      </p>
                      <p>
                        Password:{' '}
                        <strong className="select-all text-slate-900">
                          {showChefCredPassword ? createdChefCreds.password : '••••••••••••'}
                        </strong>
                      </p>
                    </div>
                    <p className="text-[10px] text-emerald-800">
                      Share these credentials directly with Chef {createdChefCreds.name} to sign in to this kitchen.
                    </p>
                  </div>
                )}
              </form>
            ) : (
              <div className="rounded-2xl bg-slate-50 p-5 ring-1 ring-slate-200 space-y-2 text-xs text-slate-700">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                  <ChefHat className="h-4 w-4 text-amber-600" /> Manager-Controlled Kitchen Team
                </h3>
                <p>
                  Chefs for <strong>{detail.restaurant.name}</strong> are created and approved directly by the Property Manager using Email &amp; Password credentials inside the Manager Dashboard.
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-2 space-y-4">
            {/* Pending Chef Access Requests */}
            {pendingChefRequests.length > 0 && (
              <div className="rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200 space-y-3">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-amber-900">
                  <Bell className="h-4 w-4 text-amber-600" /> Pending Chef Access Requests (
                  {pendingChefRequests.length})
                </h3>
                <div className="space-y-2">
                  {pendingChefRequests.map((reqUser) => (
                    <div
                      key={reqUser.userId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3.5 text-xs ring-1 ring-amber-200"
                    >
                      <div>
                        <p className="font-bold text-slate-900">{reqUser.name}</p>
                        <p className="text-slate-600">
                          {reqUser.email}
                          {reqUser.phone ? ` · ${reqUser.phone}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {actorRole === 'MANAGER' ? (
                          <>
                            <button
                              type="button"
                              disabled={processingRequestId === reqUser.userId}
                              onClick={() => handleChefDecision(reqUser, 'APPROVE')}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                            >
                              Accept Request
                            </button>
                            <button
                              type="button"
                              disabled={processingRequestId === reqUser.userId}
                              onClick={() => handleChefDecision(reqUser, 'REJECT')}
                              className="rounded-lg border border-rose-200 px-3 py-1.5 font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-60"
                            >
                              Decline
                            </button>
                          </>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                            Pending Manager Approval
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
              <div className="border-b border-slate-200 px-5 py-3.5">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  {detail.restaurant.name} · Chefs &amp; Guests ({visibleTeam.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 font-bold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleTeam.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                          No chefs or registered guests for this property yet.
                        </td>
                      </tr>
                    ) : (
                      visibleTeam.map((u) => (
                        <tr key={u.userId}>
                          <td className="px-4 py-3 font-bold text-slate-900">{u.name}</td>
                          <td className="px-4 py-3 text-slate-600">{u.email}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                u.role === 'CHEF'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {u.role === 'CHEF' ? 'Chef' : 'Guest'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`font-bold ${
                                u.approvalStatus === 'REJECTED'
                                  ? 'text-rose-600'
                                  : u.isActive
                                  ? 'text-emerald-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {u.approvalStatus === 'REJECTED'
                                ? 'Declined'
                                : u.isActive
                                ? 'Active'
                                : 'Disabled'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {u.role === 'CHEF' &&
                                u.approvalStatus === 'REJECTED' &&
                                actorRole === 'MANAGER' && (
                                  <button
                                    type="button"
                                    onClick={() => handleChefDecision(u, 'APPROVE')}
                                    className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700"
                                  >
                                    Accept Request
                                  </button>
                                )}

                              {u.role === 'CHEF' && actorRole === 'MANAGER' && (
                                resettingChefId === u.userId ? (
                                  <div className="flex flex-col gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-2 text-left">
                                    <div className="flex items-center justify-between text-[11px] font-bold text-indigo-950">
                                      <span>Review &amp; Set New Password: {u.name}</span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setResettingChefId(null);
                                          setResetChefPassword('');
                                        }}
                                        className="text-slate-400 hover:text-slate-600"
                                      >
                                        <X className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <div className="relative flex-1">
                                        <input
                                          type={showResetChefPassword ? 'text' : 'password'}
                                          minLength={6}
                                          value={resetChefPassword}
                                          onChange={(e) => setResetChefPassword(e.target.value)}
                                          placeholder="New password (min 6)"
                                          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 pr-14 text-[11px]"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => setShowResetChefPassword(!showResetChefPassword)}
                                          className="absolute right-1 top-1/2 -translate-y-1/2 px-1 text-[10px] font-bold text-indigo-600 hover:text-indigo-800"
                                        >
                                          {showResetChefPassword ? 'Hide' : 'Review'}
                                        </button>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
                                          let rand = '';
                                          for (let i = 0; i < 4; i++) rand += chars.charAt(Math.floor(Math.random() * chars.length));
                                          setResetChefPassword(`Chef#${rand}!${Math.floor(10 + Math.random() * 90)}`);
                                          setShowResetChefPassword(true);
                                        }}
                                        className="rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                                      >
                                        Suggest
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleResetChefPassword(u)}
                                        className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
                                      >
                                        Save &amp; Issue
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setResettingChefId(u.userId);
                                      setResetChefPassword('');
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                                  >
                                    <KeyRound className="h-3 w-3" /> Review / Reset Pass
                                  </button>
                                )
                              )}

                              {u.approvalStatus !== 'REJECTED' && (
                                <button
                                  onClick={() => handleToggleUserStatus(u)}
                                  className="rounded-lg border border-slate-200 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-50"
                                >
                                  {u.isActive ? 'Disable' : 'Enable'}
                                </button>
                              )}

                              {confirmDeleteId === u.userId ? (
                                <>
                                  <button
                                    onClick={() => handleDeleteUser(u)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2 py-1 font-bold text-white"
                                  >
                                    <Check className="h-3 w-3" /> Confirm
                                  </button>
                                  <button
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="rounded-lg border border-slate-200 p-1 text-slate-500"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </>
                              ) : (
                                <button
                                  onClick={() => setConfirmDeleteId(u.userId)}
                                  className="rounded-lg border border-rose-200 px-2.5 py-1 font-bold text-rose-600 hover:bg-rose-50"
                                >
                                  Remove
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
        </div>
      )}

      {/* TAB 7: PROPERTY SETTINGS */}
      {tab === 'settings' && detail.restaurant && (
        <PropertySettingsEditor
          key={`${detail.restaurant.restaurantId}-${detail.restaurant.updatedAt || ''}`}
          restaurant={detail.restaurant}
          settings={detail.settings}
          actorRole={actorRole}
          onSaved={() => {
            refreshAll();
            onToast('Property profile, hours & payment settings saved!');
          }}
          onError={onToast}
        />
      )}

      {previewQr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-left">
                <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                  Live Property QR
                </p>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  {previewQr.targetLabel}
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
            <div className="inline-block rounded-2xl border border-slate-200 bg-white p-3">
              <img src={previewQr.qrDataUrl} alt={previewQr.targetLabel} className="mx-auto h-60 w-60" />
            </div>
            <p className="break-all rounded-xl bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200">
              {previewQr.fullUrl || previewQr.targetUrl}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  const link = previewQr.fullUrl || `${window.location.origin}${previewQr.targetUrl}`;
                  try {
                    await navigator.clipboard?.writeText(link);
                    setCopiedQrLink(true);
                    setTimeout(() => setCopiedQrLink(false), 1800);
                  } catch {
                    // ignore clipboard refusal
                  }
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                {copiedQrLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedQrLink ? 'Copied' : 'Copy URL'}
              </button>
              <a
                href={previewQr.qrDataUrl}
                download={`${previewQr.restaurantId}-${previewQr.targetId}-QR.png`}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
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
