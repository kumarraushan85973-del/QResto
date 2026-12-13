import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BedDouble,
  BellRing,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  MessageSquarePlus,
  Minus,
  Plus,
  QrCode,
  Search,
  Smartphone,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Trash2,
  Utensils,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { RazorpayModal } from '../components/RazorpayModal';
import {
  AvailabilityBadge,
  OrderProgressTimeline,
  OrderStatusBadge,
} from '../components/StatusBadge';
import { useAuth } from '../context/useAuth';
import { CartProvider } from '../context/CartContext';
import { useCart } from '../context/useCart';
import { api, getErrorMessage, resolveMediaUrl } from '../lib/api';
import { getSocket } from '../lib/socket';
import type {
  Category,
  Dish,
  LocationInfo,
  Order,
  PaymentMethod,
  RazorpaySessionPayload,
  Restaurant,
  RestaurantSettings,
  ReviewItem,
} from '../types';

interface MenuResponse {
  restaurant: Restaurant;
  settings: RestaurantSettings;
  location: LocationInfo | null;
  kitchenWorkload: {
    activeOrders: number;
    extraMinutes: number;
    note: string;
  };
  categories: Category[];
  dishes: Dish[];
}

function makeIdempotencyKey() {
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function CustomerMenuContent({
  restaurantId,
  tableId,
}: {
  restaurantId: string;
  tableId?: string;
}) {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { items, totalItems, subtotal, addItem, updateQuantity, removeItem, clearCart, syncWithLiveDishes } =
    useCart();

  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [availableOnly, setAvailableOnly] = useState(false);

  const [cartOpen, setCartOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [ordersTab, setOrdersTab] = useState<'table' | 'account'>('table');
  const [assistOpen, setAssistOpen] = useState(false);
  const [reviewsOpen, setReviewsOpen] = useState(false);

  const [customerNameDraft, setCustomerNameDraft] = useState<string | null>(null);
  const [customerPhoneDraft, setCustomerPhoneDraft] = useState<string | null>(null);
  const customerName = customerNameDraft ?? user?.name ?? '';
  const customerPhone = customerPhoneDraft ?? user?.phone ?? '';
  const [orderNotes, setOrderNotes] = useState('');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethod>('GPAY');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(makeIdempotencyKey);

  const [activeRazorpay, setActiveRazorpay] = useState<{
    order: Order;
    razorpay: RazorpaySessionPayload;
  } | null>(null);

  const [assistType, setAssistType] = useState<
    'WAITER_ASSISTANCE' | 'WATER_REFILL' | 'BILL_REQUEST' | 'CLEANING' | 'OTHER'
  >('WAITER_ASSISTANCE');
  const [assistMsg, setAssistMsg] = useState('');
  const [assistSending, setAssistSending] = useState(false);

  // Review state
  const [reviewDishId, setReviewDishId] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  const [liveToast, setLiveToast] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [payingOrderId, setPayingOrderId] = useState<string | null>(null);


  const {
    data: menuData,
    isLoading,
    error: menuError,
    refetch: refetchMenu,
    isFetching: isRefetchingMenu,
  } = useQuery<MenuResponse>({
    queryKey: ['menu', restaurantId, tableId],
    // Automatic HTTP polling fallback when Socket.IO is unavailable (e.g. serverless hosting)
    refetchInterval: socketConnected ? false : 5000,
    queryFn: async () => {
      const params = tableId ? `?tableId=${encodeURIComponent(tableId)}&scan=1` : '';
      const res = await api.get(`/menu/${restaurantId}${params}`);
      return res.data;
    },
  });

  const { data: tableOrders = [], refetch: refetchOrders } = useQuery<Order[]>({
    queryKey: ['table-orders', restaurantId, tableId],
    enabled: Boolean(tableId),
    refetchInterval: socketConnected ? false : 5000,
    queryFn: async () => {
      const res = await api.get(`/orders/table/${restaurantId}/${tableId}`);
      return res.data.orders;
    },
  });

  const { data: myAccountOrders = [], refetch: refetchMyOrders } = useQuery<Order[]>({
    queryKey: ['my-orders', user?.userId],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.get('/orders/my');
      return res.data.orders;
    },
  });

  const { data: reviewsData, refetch: refetchReviews } = useQuery<{
    summary: { averageRating: number | null; totalReviews: number };
    reviews: ReviewItem[];
  }>({
    queryKey: ['reviews', restaurantId],
    queryFn: async () => {
      const res = await api.get(`/reviews/restaurant/${restaurantId}`);
      return res.data;
    },
  });

  function showToast(msg: string) {
    setLiveToast(msg);
    setTimeout(() => {
      setLiveToast((cur) => (cur === msg ? null : cur));
    }, 4000);
  }

  // Real-time Socket.IO synchronization
  useEffect(() => {
    const socket = getSocket();

    const joinRooms = () => {
      setSocketConnected(true);
      socket.emit('join:restaurant', restaurantId);
      if (tableId) {
        socket.emit('join:table', { restaurantId, tableId });
      }
    };

    const handleDisconnect = () => setSocketConnected(false);

    if (socket.connected) {
      joinRooms();
    }
    socket.on('connect', joinRooms);
    socket.on('disconnect', handleDisconnect);

    const handleMenuSync = (payload: any) => {
      queryClient.invalidateQueries({ queryKey: ['menu', restaurantId, tableId] });
      if (payload?.dish?.name) {
        if (payload.type === 'dish:availability') {
          showToast(
            `${payload.dish.name} is now ${
              payload.dish.availability === 'AVAILABLE'
                ? 'Available'
                : payload.dish.availability === 'LIMITED_STOCK'
                ? 'Limited Stock'
                : 'Unavailable'
            }`
          );
        } else if (payload.type === 'dish:updated') {
          showToast(`Menu updated: ${payload.dish.name} (₹${payload.dish.price})`);
        } else if (payload.type === 'dish:created') {
          showToast(`New dish added: ${payload.dish.name}`);
        }
      }
    };

    const handleRestaurantUpdate = () => {
      queryClient.invalidateQueries({ queryKey: ['menu', restaurantId, tableId] });
    };

    const handleOrderUpdate = (updatedOrder: Order) => {
      queryClient.invalidateQueries({ queryKey: ['table-orders', restaurantId, tableId] });
      if (user) {
        queryClient.invalidateQueries({ queryKey: ['my-orders', user.userId] });
      }
      if (updatedOrder?.orderId && updatedOrder?.status) {
        showToast(`Order ${updatedOrder.orderId} is now ${updatedOrder.status.replace(/_/g, ' ')}`);
      }
    };

    socket.on('menu:updated', handleMenuSync);
    socket.on('restaurant:updated', handleRestaurantUpdate);
    socket.on('order:new', handleOrderUpdate);
    socket.on('order:status', handleOrderUpdate);

    return () => {
      socket.off('connect', joinRooms);
      socket.off('disconnect', handleDisconnect);
      socket.off('menu:updated', handleMenuSync);
      socket.off('restaurant:updated', handleRestaurantUpdate);
      socket.off('order:new', handleOrderUpdate);
      socket.off('order:status', handleOrderUpdate);
    };
  }, [restaurantId, tableId, user, queryClient]);

  // Keep cart prices & availability synced with live menu
  useEffect(() => {
    if (menuData?.dishes) {
      syncWithLiveDishes(menuData.dishes);
    }
  }, [menuData?.dishes, syncWithLiveDishes]);

  const effectivePaymentMethod: PaymentMethod = useMemo(() => {
    const s = menuData?.settings;
    if (!s) return selectedPaymentMethod;
    if (selectedPaymentMethod !== 'CASH' && !s.razorpayEnabled && s.cashEnabled) return 'CASH';
    if (selectedPaymentMethod === 'CASH' && !s.cashEnabled && s.razorpayEnabled) return 'GPAY';
    return selectedPaymentMethod;
  }, [menuData?.settings, selectedPaymentMethod]);

  const filteredDishes = useMemo(() => {
    const dishes = menuData?.dishes || [];
    return dishes.filter((d) => {
      if (selectedCategory !== 'ALL' && d.categoryId !== selectedCategory) return false;
      if (vegOnly && !d.isVeg) return false;
      if (availableOnly && d.availability === 'UNAVAILABLE') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          d.name.toLowerCase().includes(q) ||
          d.description.toLowerCase().includes(q) ||
          d.dishId.toLowerCase().includes(q) ||
          d.categoryName.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [menuData?.dishes, selectedCategory, vegOnly, availableOnly, searchQuery]);

  const taxRate = menuData?.settings?.taxRate ?? 5;
  const serviceChargeRate = menuData?.settings?.serviceChargeRate ?? 0;
  const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
  const serviceChargeAmount = Number(((subtotal * serviceChargeRate) / 100).toFixed(2));
  const grandTotal = Number((subtotal + taxAmount + serviceChargeAmount).toFixed(2));
  const maxDishPrep = items.reduce((m, e) => Math.max(m, e.dish.prepTimeMinutes), 10);
  const estimatedTotalPrep = maxDishPrep + (menuData?.kitchenWorkload.extraMinutes || 0);

  const qtyByDishId = useMemo(() => {
    const m = new Map<string, number>();
    for (const item of items) m.set(item.dish.dishId, item.quantity);
    return m;
  }, [items]);

  async function handlePlaceOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!tableId) {
      setCheckoutError('Please scan a table or room QR code to place an order.');
      return;
    }
    if (items.length === 0) return;

    setPlacingOrder(true);
    setCheckoutError('');

    try {
      const res = await api.post('/orders', {
        restaurantId,
        tableOrRoomId: tableId,
        customerName: customerName.trim() || 'Guest',
        customerPhone: customerPhone.trim(),
        notes: orderNotes.trim(),
        paymentMethod: effectivePaymentMethod,
        idempotencyKey,
        items: items.map((i) => ({ dishId: i.dish.dishId, quantity: i.quantity })),
      });

      const createdOrder: Order = res.data.order;
      clearCart();
      setOrderNotes('');
      setIdempotencyKey(makeIdempotencyKey());

      await refetchOrders();
      if (user) refetchMyOrders();
      queryClient.invalidateQueries({ queryKey: ['menu', restaurantId, tableId] });
      setCartOpen(false);

      if (effectivePaymentMethod !== 'CASH' && res.data.razorpay) {
        setActiveRazorpay({ order: createdOrder, razorpay: res.data.razorpay });
      } else {
        setOrdersTab('table');
        setOrdersOpen(true);
        showToast(`Order ${createdOrder.orderId} sent to the kitchen!`);
      }
    } catch (err) {
      setCheckoutError(getErrorMessage(err, 'Could not place order. Please try again.'));
    } finally {
      setPlacingOrder(false);
    }
  }

  async function handleCancelOrder(ord: Order) {
    setCancellingOrderId(ord.orderId);
    try {
      await api.post(`/orders/${ord.orderId}/cancel`, {
        restaurantId: ord.restaurantId,
        tableOrRoomId: ord.tableOrRoomId,
        reason: 'Cancelled by customer before food preparation',
      });
      setConfirmCancelId(null);
      await refetchOrders();
      if (user) refetchMyOrders();
      queryClient.invalidateQueries({ queryKey: ['menu', restaurantId, tableId] });
      showToast(`Order ${ord.orderId} cancelled & stock restored.`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not cancel order.'));
    } finally {
      setCancellingOrderId(null);
    }
  }

  async function handleResumePayment(ord: Order) {
    setPayingOrderId(ord.orderId);
    try {
      const res = await api.post(`/orders/${ord.orderId}/payment-session`, {
        restaurantId: ord.restaurantId,
        tableOrRoomId: ord.tableOrRoomId,
        paymentMethod: ord.paymentMethod === 'CASH' ? 'UPI' : ord.paymentMethod,
      });
      setOrdersOpen(false);
      setActiveRazorpay({
        order: res.data.order || ord,
        razorpay: res.data.razorpay,
      });
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not open payment checkout.'));
    } finally {
      setPayingOrderId(null);
    }
  }

  async function handleSendAssistance(e: React.FormEvent) {
    e.preventDefault();
    if (!tableId) return;
    setAssistSending(true);
    try {
      await api.post('/assistance', {
        restaurantId,
        tableOrRoomId: tableId,
        requestType: assistType,
        message: assistMsg,
      });
      setAssistMsg('');
      setAssistOpen(false);
      showToast('Staff has been notified and is on the way!');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to send staff request.'));
    } finally {
      setAssistSending(false);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    setReviewSubmitting(true);
    try {
      await api.post('/reviews', {
        restaurantId,
        dishId: reviewDishId || undefined,
        customerName: customerName.trim() || user?.name || 'Guest',
        rating: reviewRating,
        comment: reviewComment.trim(),
      });
      setReviewComment('');
      setReviewDishId('');
      await refetchReviews();
      queryClient.invalidateQueries({ queryKey: ['menu', restaurantId, tableId] });
      showToast('Thank you! Your review has been published.');
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not submit review.'));
    } finally {
      setReviewSubmitting(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center space-y-3">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-orange-500 border-t-transparent" />
          <p className="text-sm font-semibold text-slate-600">Loading live digital menu...</p>
        </div>
      </div>
    );
  }

  if (menuError || !menuData) {
    const statusCode = (menuError as any)?.response?.status;
    const isNotFound = statusCode === 404;
    const isServerIssue = !statusCode || statusCode >= 500;
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md rounded-2xl bg-white p-6 text-center shadow-lg ring-1 ring-slate-200">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
          <h2 className="mt-3 text-lg font-bold text-slate-900">
            {isNotFound
              ? 'Restaurant Menu Not Found'
              : isServerIssue
              ? 'Kitchen Server Unavailable'
              : 'Could Not Load Menu'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isServerIssue && !((menuError as any)?.response?.data?.error)
              ? 'Cannot reach the backend API on port 5000. Make sure the backend server is running and try again.'
              : getErrorMessage(menuError, `Could not load menu for ${restaurantId}.`)}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => refetchMenu()}
              disabled={isRefetchingMenu}
              className="rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60"
            >
              {isRefetchingMenu ? 'Retrying...' : 'Retry Now'}
            </button>
            <Link
              to="/"
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
            >
              Back to SmartServe Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { restaurant, categories, location, kitchenWorkload, settings } = menuData;
  const activeOrders = tableOrders.filter((o) => !['SERVED', 'CANCELLED'].includes(o.status));
  const displayedOrders = ordersTab === 'account' && user ? myAccountOrders : tableOrders;

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      {/* Live Sync Toast */}
      {liveToast && (
        <div className="fixed top-4 right-4 left-4 z-50 mx-auto max-w-md animate-bounce">
          <div className="flex items-center gap-2.5 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-xl">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{liveToast}</span>
          </div>
        </div>
      )}

      {/* Restaurant & Verified QR Table/Room Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto max-w-5xl px-4 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                to="/"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 text-white shadow-sm"
                title="SmartServe AI Home"
              >
                <Store className="h-5 w-5" />
              </Link>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-base sm:text-lg font-extrabold text-slate-900">
                    {restaurant.name}
                  </h1>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      restaurant.isOpen
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {restaurant.isOpen ? 'Open' : 'Closed'}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>
                    Hours: {restaurant.openingTime} – {restaurant.closingTime}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <Wifi className={`h-3 w-3 ${socketConnected ? 'text-emerald-500' : 'text-amber-500'}`} />
                    {socketConnected ? 'Live Sync' : 'Live Sync (Auto-Poll)'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {location ? (
                <div className="inline-flex items-center gap-1.5 rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-800 ring-1 ring-orange-200">
                  {location.type === 'ROOM' ? (
                    <BedDouble className="h-3.5 w-3.5 text-orange-600" />
                  ) : (
                    <Utensils className="h-3.5 w-3.5 text-orange-600" />
                  )}
                  <span>{location.label}</span>
                  <span className="hidden sm:inline text-orange-600/80 font-medium">
                    ({location.detail})
                  </span>
                </div>
              ) : tableId ? (
                <div className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 ring-1 ring-rose-200">
                  Invalid Table/Room: {tableId}
                </div>
              ) : null}

              <button
                onClick={() => setReviewsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
                title="View & Submit Reviews"
              >
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                <span>
                  {reviewsData?.summary?.averageRating ? reviewsData.summary.averageRating : 'Reviews'}
                </span>
              </button>

              {tableId && (
                <>
                  <button
                    onClick={() => setAssistOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
                    title="Request Staff Assistance"
                  >
                    <BellRing className="h-3.5 w-3.5 text-amber-500" />
                    <span className="hidden sm:inline">Call Staff</span>
                  </button>

                  <button
                    onClick={() => setOrdersOpen(true)}
                    className="relative inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
                  >
                    <History className="h-3.5 w-3.5 text-indigo-600" />
                    <span>Orders</span>
                    {activeOrders.length > 0 && (
                      <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-600 px-1 text-[10px] font-bold text-white">
                        {activeOrders.length}
                      </span>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Search & Filter Bar */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dishes (e.g., Paneer, Dosa, Chai, FOOD101)..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs sm:text-sm outline-none focus:border-orange-500 focus:bg-white"
              />
            </div>

            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition ring-1 ${
                vegOnly
                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-300'
                  : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              Veg Only
            </button>

            <button
              type="button"
              onClick={() => setAvailableOnly((v) => !v)}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition ring-1 ${
                availableOnly
                  ? 'bg-orange-50 text-orange-700 ring-orange-300'
                  : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              In Stock Only
            </button>
          </div>

          {/* Category Navigation */}
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                selectedCategory === 'ALL'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All Menu
            </button>
            {categories.map((cat) => (
              <button
                key={cat.categoryId}
                type="button"
                onClick={() => setSelectedCategory(cat.categoryId)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  selectedCategory === cat.categoryId
                    ? 'bg-orange-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-4 py-6">
        {/* Active order mini banner */}
        {activeOrders.length > 0 && (
          <div
            onClick={() => setOrdersOpen(true)}
            className="mb-5 cursor-pointer rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 p-4 text-white shadow-md transition hover:brightness-105"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-100">
                  Live Kitchen Tracker · {activeOrders[0].orderId}
                </p>
                <p className="mt-0.5 text-sm font-bold">
                  Status: {activeOrders[0].status.replace(/_/g, ' ')} · Est.{' '}
                  {activeOrders[0].estimatedPrepMinutes} mins
                </p>
              </div>
              <span className="rounded-xl bg-white/20 px-3 py-1.5 text-xs font-bold">
                Track Live →
              </span>
            </div>
          </div>
        )}

        {/* Kitchen Workload Info */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900 ring-1 ring-amber-200/80">
          <div className="flex items-center gap-2 font-medium">
            <Clock className="h-4 w-4 text-amber-600" />
            <span>
              Kitchen Queue: <strong>{kitchenWorkload.activeOrders} active order(s)</strong>
              {kitchenWorkload.extraMinutes > 0
                ? ` (+~${kitchenWorkload.extraMinutes} min workload buffer)`
                : ' (Fast serving!)'}
            </span>
          </div>
          <span className="text-[11px] text-amber-700">{kitchenWorkload.note}</span>
        </div>

        {/* Dish Grid */}
        {filteredDishes.length === 0 ? (
          <div className="rounded-2xl bg-white p-10 text-center ring-1 ring-slate-200">
            <p className="text-sm font-semibold text-slate-600">
              No dishes matched your current filters.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredDishes.map((dish) => {
              const qty = qtyByDishId.get(dish.dishId) || 0;
              const unavailable = dish.availability === 'UNAVAILABLE' || dish.stockQuantity <= 0;

              return (
                <article
                  key={dish.dishId}
                  className={`group flex flex-col overflow-hidden rounded-2xl bg-white shadow-sm ring-1 transition ${
                    unavailable
                      ? 'opacity-75 ring-rose-200/80'
                      : 'ring-slate-200 hover:shadow-md hover:ring-orange-200'
                  }`}
                >
                  <div className="relative h-44 w-full overflow-hidden bg-slate-100">
                    {dish.imageUrl ? (
                      <img
                        src={resolveMediaUrl(dish.imageUrl)}
                        alt={dish.name}
                        className={`h-full w-full object-cover transition duration-300 ${
                          unavailable ? 'grayscale' : 'group-hover:scale-105'
                        }`}
                        onError={(e) => {
                          (e.target as HTMLImageElement).src =
                            'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80';
                        }}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-400">
                        <Utensils className="h-10 w-10" />
                      </div>
                    )}

                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded bg-white/95 shadow-sm ring-1 ${
                          dish.isVeg ? 'ring-emerald-600' : 'ring-rose-600'
                        }`}
                        title={dish.isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                      >
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            dish.isVeg ? 'bg-emerald-600' : 'bg-rose-600'
                          }`}
                        />
                      </span>
                      {dish.isSpecial && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                          <Sparkles className="h-2.5 w-2.5" /> Special
                        </span>
                      )}
                    </div>

                    <span className="absolute top-2.5 right-2.5 rounded-lg bg-slate-900/75 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                      {dish.dishId}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-orange-600">
                            {dish.categoryName}
                          </span>
                          {dish.avgRating && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewDishId(dish.dishId);
                                setReviewsOpen(true);
                              }}
                              className="inline-flex items-center gap-0.5 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700"
                            >
                              <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-500" />
                              {dish.avgRating} ({dish.reviewCount})
                            </button>
                          )}
                        </div>
                        <h3 className="font-display text-base font-bold text-slate-900">
                          {dish.name}
                        </h3>
                      </div>
                      <span className="shrink-0 text-base font-extrabold text-slate-900">
                        ₹{dish.price}
                      </span>
                    </div>

                    <p className="mt-1.5 line-clamp-2 flex-1 text-xs leading-relaxed text-slate-500">
                      {dish.description || 'Freshly prepared to order by our kitchen team.'}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <AvailabilityBadge
                        availability={dish.availability}
                        stockQuantity={dish.availability === 'LIMITED_STOCK' ? dish.stockQuantity : undefined}
                      />
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                        <Clock className="h-3.5 w-3.5" />
                        {dish.prepTimeMinutes} min
                      </span>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100">
                      {unavailable ? (
                        <button
                          disabled
                          className="w-full cursor-not-allowed rounded-xl bg-rose-50 py-2 text-xs font-bold text-rose-500 ring-1 ring-rose-200"
                        >
                          Currently Unavailable
                        </button>
                      ) : qty > 0 ? (
                        <div className="flex items-center justify-between rounded-xl bg-orange-600 px-2 py-1 text-white shadow-sm">
                          <button
                            type="button"
                            onClick={() => updateQuantity(dish.dishId, qty - 1)}
                            className="rounded-lg p-1.5 hover:bg-white/20"
                            aria-label={`Decrease quantity of ${dish.name}`}
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="text-sm font-extrabold">{qty} in cart</span>
                          <button
                            type="button"
                            disabled={qty >= dish.stockQuantity}
                            onClick={() => addItem(dish)}
                            className="rounded-lg p-1.5 hover:bg-white/20 disabled:opacity-40"
                            aria-label={`Increase quantity of ${dish.name}`}
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!restaurant.isOpen}
                          onClick={() => addItem(dish)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-slate-300"
                        >
                          <Plus className="h-4 w-4" />
                          {restaurant.isOpen ? 'Add to Cart' : 'Restaurant Closed'}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Floating Bottom Cart Bar */}
      {totalItems > 0 && (
        <div className="fixed right-4 bottom-4 left-4 z-40 mx-auto max-w-2xl">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex w-full items-center justify-between rounded-2xl bg-slate-900 px-5 py-3.5 text-white shadow-2xl transition hover:bg-slate-800"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500 font-extrabold">
                {totalItems}
              </div>
              <div className="text-left">
                <p className="text-xs font-medium text-slate-300">
                  {location ? location.label : 'Your Cart'}
                </p>
                <p className="text-sm font-extrabold">₹{grandTotal.toFixed(2)} (incl. taxes)</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold">
              <ShoppingBag className="h-4 w-4" />
              View Cart & Order
            </span>
          </button>
        </div>
      )}

      {/* Cart & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900">Your Order</h2>
                <p className="text-xs text-slate-500">
                  {location ? `${location.label} · ${restaurant.name}` : restaurant.name}
                </p>
              </div>
              <button
                onClick={() => setCartOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handlePlaceOrder} className="flex flex-1 flex-col overflow-y-auto p-5 space-y-4">
              {items.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500">Your cart is empty.</p>
              ) : (
                <>
                  <div className="space-y-3">
                    {items.map((entry) => (
                      <div
                        key={entry.dish.dishId}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {entry.dish.name}
                          </p>
                          <p className="text-xs text-slate-500">
                            ₹{entry.dish.price} × {entry.quantity} = ₹
                            {(entry.dish.price * entry.quantity).toFixed(2)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateQuantity(entry.dish.dishId, entry.quantity - 1)}
                            className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-6 text-center text-xs font-bold">
                            {entry.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={entry.quantity >= entry.dish.stockQuantity}
                            onClick={() => addItem(entry.dish)}
                            className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100 disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(entry.dish.dishId)}
                            className="ml-1 rounded-lg p-1 text-rose-500 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Estimated Prep Time */}
                  <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">
                    <div className="flex items-center gap-1.5 font-bold">
                      <Clock className="h-4 w-4 text-amber-600" />
                      Estimated Serving Time: ~{estimatedTotalPrep} minutes
                    </div>
                    <p className="mt-0.5 text-[11px] text-amber-700">
                      Includes {maxDishPrep} min dish prep + {kitchenWorkload.extraMinutes} min
                      current kitchen queue. Estimate may change as orders arrive.
                    </p>
                  </div>

                  {/* Customer details */}
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerNameDraft(e.target.value)}
                      placeholder="Your Name (optional)"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-orange-500"
                    />
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhoneDraft(e.target.value)}
                      placeholder="Phone Number (optional)"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-orange-500"
                    />
                    <textarea
                      rows={2}
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      placeholder="Cooking instructions (e.g., Less spicy, no onions)..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-orange-500"
                    />
                  </div>

                  {/* Payment Option */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-700">Select Payment Mode</p>
                    <div className="grid grid-cols-3 gap-2">
                      {settings.razorpayEnabled && (
                        <>
                          <button
                            type="button"
                            onClick={() => setSelectedPaymentMethod('GPAY')}
                            className={`flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-[11px] font-bold transition ${
                              effectivePaymentMethod === 'GPAY'
                                ? 'border-blue-600 bg-blue-50 text-blue-700 ring-1 ring-blue-500'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Smartphone className="h-4 w-4" />
                            GPay
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedPaymentMethod('PAYTM')}
                            className={`flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-[11px] font-bold transition ${
                              effectivePaymentMethod === 'PAYTM'
                                ? 'border-sky-600 bg-sky-50 text-sky-700 ring-1 ring-sky-500'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Smartphone className="h-4 w-4" />
                            Paytm
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedPaymentMethod('PHONEPE')}
                            className={`flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-[11px] font-bold transition ${
                              effectivePaymentMethod === 'PHONEPE'
                                ? 'border-purple-600 bg-purple-50 text-purple-700 ring-1 ring-purple-500'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Smartphone className="h-4 w-4" />
                            PhonePe
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedPaymentMethod('UPI')}
                            className={`flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-[11px] font-bold transition ${
                              effectivePaymentMethod === 'UPI'
                                ? 'border-teal-600 bg-teal-50 text-teal-700 ring-1 ring-teal-500'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <QrCode className="h-4 w-4" />
                            Any UPI QR
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedPaymentMethod('CARD')}
                            className={`flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-[11px] font-bold transition ${
                              effectivePaymentMethod === 'CARD' || effectivePaymentMethod === 'RAZORPAY'
                                ? 'border-indigo-600 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <CreditCard className="h-4 w-4" />
                            Card / Bank
                          </button>
                        </>
                      )}
                      {settings.cashEnabled && (
                        <button
                          type="button"
                          onClick={() => setSelectedPaymentMethod('CASH')}
                          className={`flex flex-col items-center justify-center gap-1 rounded-xl border p-2.5 text-[11px] font-bold transition ${
                            effectivePaymentMethod === 'CASH'
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Wallet className="h-4 w-4" />
                          Cash
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Totals */}
                  <div className="space-y-1.5 rounded-xl bg-slate-50 p-3.5 text-xs ring-1 ring-slate-200">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span>₹{subtotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>GST / Tax ({taxRate}%)</span>
                      <span>₹{taxAmount.toFixed(2)}</span>
                    </div>
                    {serviceChargeRate > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>Service Charge ({serviceChargeRate}%)</span>
                        <span>₹{serviceChargeAmount.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-slate-900">
                      <span>Total</span>
                      <span>₹{grandTotal.toFixed(2)}</span>
                    </div>
                  </div>

                  {checkoutError && (
                    <div className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700 ring-1 ring-rose-200">
                      {checkoutError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={placingOrder || !tableId}
                    className="w-full rounded-xl bg-orange-600 py-3.5 text-sm font-bold text-white shadow-lg shadow-orange-600/25 transition hover:bg-orange-700 disabled:opacity-50"
                  >
                    {placingOrder
                      ? 'Submitting Order...'
                      : !tableId
                      ? 'Scan Table QR to Order'
                      : `Place Order · ₹${grandTotal.toFixed(2)}`}
                  </button>
                </>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Live Order Tracker & Order History Drawer */}
      {ordersOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900">
                  Live Orders & History
                </h2>
                <p className="text-xs text-slate-500">
                  {location ? location.label : tableId} · Auto-updates in real time
                </p>
              </div>
              <button
                onClick={() => setOrdersOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {user && (
              <div className="grid grid-cols-2 gap-2 border-b border-slate-100 px-5 py-2.5 bg-slate-50">
                <button
                  type="button"
                  onClick={() => setOrdersTab('table')}
                  className={`rounded-xl py-1.5 text-xs font-bold transition ${
                    ordersTab === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  This Table / Room ({tableOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOrdersTab('account')}
                  className={`rounded-xl py-1.5 text-xs font-bold transition ${
                    ordersTab === 'account' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  My Account Orders ({myAccountOrders.length})
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {displayedOrders.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500">
                  No orders found yet.
                </p>
              ) : (
                displayedOrders.map((ord) => (
                  <div
                    key={ord.orderId}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-extrabold text-slate-900">
                          {ord.orderId}
                        </span>
                        <span className="ml-2 text-xs text-slate-500">
                          {ord.locationLabel} ·{' '}
                          {new Date(ord.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <OrderStatusBadge status={ord.status} />
                    </div>

                    <OrderProgressTimeline status={ord.status} />

                    <div className="rounded-xl bg-slate-50 p-3 text-xs space-y-1">
                      {ord.items.map((it, idx) => (
                        <div key={idx} className="flex justify-between text-slate-700">
                          <span>
                            {it.quantity} × {it.dishName}
                          </span>
                          <span className="font-semibold">₹{it.lineTotal.toFixed(2)}</span>
                        </div>
                      ))}
                      {(ord.serviceChargeAmount ?? 0) > 0 && (
                        <div className="flex justify-between text-slate-500">
                          <span>Service Charge</span>
                          <span>₹{(ord.serviceChargeAmount ?? 0).toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold text-slate-900">
                        <span>
                          Total ({ord.paymentMethod} · {ord.paymentStatus})
                        </span>
                        <span>₹{ord.totalAmount.toFixed(2)}</span>
                      </div>
                    </div>

                    {!['SERVED', 'CANCELLED'].includes(ord.status) ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-medium text-amber-700">
                            Estimated serving time: ~{ord.estimatedPrepMinutes} mins (may adjust with
                            kitchen load)
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            {ord.paymentMethod !== 'CASH' && ord.paymentStatus === 'PENDING' && (
                              <button
                                type="button"
                                disabled={payingOrderId === ord.orderId}
                                onClick={() => handleResumePayment(ord)}
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                              >
                                <CreditCard className="h-3 w-3" />
                                {payingOrderId === ord.orderId ? 'Opening...' : 'Pay Now'}
                              </button>
                            )}
                            {['ORDER_PLACED', 'ACCEPTED'].includes(ord.status) && confirmCancelId !== ord.orderId && (
                              <button
                                type="button"
                                disabled={cancellingOrderId === ord.orderId}
                                onClick={() => setConfirmCancelId(ord.orderId)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                              >
                                Cancel Order
                              </button>
                            )}
                          </div>
                        </div>
                        {['ORDER_PLACED', 'ACCEPTED'].includes(ord.status) && confirmCancelId === ord.orderId && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px]">
                            <span className="font-semibold text-rose-800">
                              Cancel before cooking starts?
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={cancellingOrderId === ord.orderId}
                                onClick={() => handleCancelOrder(ord)}
                                className="rounded-lg bg-rose-600 px-2.5 py-1 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                              >
                                {cancellingOrderId === ord.orderId ? 'Cancelling...' : 'Yes, Cancel'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(null)}
                                className="rounded-lg bg-white px-2.5 py-1 font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                              >
                                Keep Order
                              </button>
                            </div>
                          </div>
                        )}
                        {['PREPARING', 'READY_TO_SERVE'].includes(ord.status) && (
                          <p className="text-[11px] text-slate-500">
                            Food preparation has started — cancellation is disabled.
                          </p>
                        )}
                      </div>
                    ) : ord.status === 'SERVED' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewDishId(ord.items[0]?.dishId || '');
                          setOrdersOpen(false);
                          setReviewsOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-600 hover:underline"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                        Rate & Review this order
                      </button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dish & Restaurant Reviews Drawer */}
      {reviewsOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900">
                  Diner Reviews
                </h2>
                <p className="text-xs text-slate-500">
                  {reviewsData?.summary?.totalReviews || 0} verified reviews · Avg{' '}
                  {reviewsData?.summary?.averageRating ?? 'N/A'} ★
                </p>
              </div>
              <button
                onClick={() => setReviewsOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <form
                onSubmit={handleSubmitReview}
                className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 space-y-3 text-xs"
              >
                <p className="font-bold text-slate-800">Leave a Rating</p>
                <select
                  value={reviewDishId}
                  onChange={(e) => setReviewDishId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold"
                >
                  <option value="">Overall Restaurant Experience</option>
                  {menuData.dishes.map((d) => (
                    <option key={d.dishId} value={d.dishId}>
                      {d.name} ({d.dishId})
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className="rounded-lg p-1 hover:bg-amber-100"
                    >
                      <Star
                        className={`h-5 w-5 ${
                          star <= reviewRating
                            ? 'fill-amber-400 text-amber-500'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-1 font-bold text-slate-700">{reviewRating}/5</span>
                </div>
                <textarea
                  rows={2}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share your feedback about the taste or service..."
                  className="w-full rounded-xl border border-slate-200 bg-white p-2.5 outline-none focus:border-orange-500"
                />
                <button
                  type="submit"
                  disabled={reviewSubmitting}
                  className="w-full rounded-xl bg-orange-600 py-2.5 font-bold text-white hover:bg-orange-700 disabled:opacity-60"
                >
                  {reviewSubmitting ? 'Submitting...' : 'Submit Review'}
                </button>
              </form>

              <div className="space-y-3">
                {(reviewsData?.reviews || []).length === 0 ? (
                  <p className="text-center text-xs text-slate-400">No reviews yet.</p>
                ) : (
                  (reviewsData?.reviews || []).map((rv) => (
                    <div
                      key={rv.reviewId}
                      className="rounded-2xl border border-slate-200 p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{rv.customerName}</span>
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-700">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                          {rv.rating}
                        </span>
                      </div>
                      {rv.dishName && (
                        <p className="text-[11px] font-semibold text-orange-600">
                          {rv.dishName} ({rv.dishId})
                        </p>
                      )}
                      {rv.comment && <p className="text-slate-600">{rv.comment}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Request Staff Assistance Modal */}
      {assistOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Request Staff Assistance
              </h3>
              <button
                onClick={() => setAssistOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSendAssistance} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'WAITER_ASSISTANCE' as const, label: 'Call Waiter' },
                  { id: 'WATER_REFILL' as const, label: 'Water / Cutlery' },
                  { id: 'BILL_REQUEST' as const, label: 'Request Bill' },
                  { id: 'CLEANING' as const, label: 'Table Cleaning' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAssistType(opt.id)}
                    className={`rounded-xl border py-2.5 text-xs font-bold transition ${
                      assistType === opt.id
                        ? 'border-orange-600 bg-orange-50 text-orange-700'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={assistMsg}
                onChange={(e) => setAssistMsg(e.target.value)}
                placeholder="Optional note for staff..."
                className="w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-orange-500"
              />
              <button
                type="submit"
                disabled={assistSending}
                className="w-full rounded-xl bg-amber-500 py-3 text-xs font-bold text-white shadow-md hover:bg-amber-600 disabled:opacity-60"
              >
                {assistSending
                  ? 'Notifying Staff...'
                  : `Send Request for ${location?.label || tableId}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Razorpay Checkout Modal */}
      {activeRazorpay && (
        <RazorpayModal
          order={activeRazorpay.order}
          razorpay={activeRazorpay.razorpay}
          onSuccess={() => {
            setActiveRazorpay(null);
            refetchOrders();
            if (user) refetchMyOrders();
            setOrdersOpen(true);
            showToast(`Payment confirmed for ${activeRazorpay.order.orderId}!`);
          }}
          onClose={() => {
            setActiveRazorpay(null);
            setOrdersOpen(true);
          }}
        />
      )}
    </div>
  );
}

export function CustomerMenuPage() {
  const { restaurantId = 'REST001', tableId } = useParams<{
    restaurantId: string;
    tableId?: string;
  }>();

  const storageKey = `smartserve_cart_${restaurantId}_${tableId || 'browse'}`;
  return (
    <CartProvider key={storageKey} storageKey={storageKey}>
      <CustomerMenuContent restaurantId={restaurantId} tableId={tableId} />
    </CartProvider>
  );
}
