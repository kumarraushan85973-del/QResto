import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Check,
  ChefHat,
  Clock,
  Edit3,
  ImagePlus,
  Minus,
  Plus,
  Search,
  Trash2,
  Utensils,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { AvailabilityBadge, OrderStatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/useAuth';
import { api, getErrorMessage, resolveMediaUrl } from '../lib/api';
import { getSocket } from '../lib/socket';
import type {
  AssistanceRequest,
  Category,
  Dish,
  DishAvailability,
  Order,
  OrderStatus,
  Restaurant,
} from '../types';

const dishFormSchema = z.object({
  dishCode: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[A-Za-z0-9_-]{3,32}$/.test(v), {
      message: 'Dish code must be 3-32 alphanumeric/dash/underscore characters',
    }),
  categoryId: z.string().min(1, 'Category is required'),
  name: z.string().trim().min(2, 'Dish name must be at least 2 characters').max(150),
  description: z.string().trim().max(800),
  price: z.coerce.number().min(0, 'Price must be >= 0').max(100000),
  prepTimeMinutes: z.coerce.number().int().min(1, 'Prep time >= 1 min').max(240),
  stockQuantity: z.coerce.number().int().min(0, 'Stock >= 0').max(10000),
  availability: z.enum(['AVAILABLE', 'UNAVAILABLE', 'LIMITED_STOCK']),
  imageUrl: z.string().trim().max(1000),
  isVeg: z.boolean(),
  isSpecial: z.boolean(),
});

type DishFormValues = z.infer<typeof dishFormSchema>;

export function ChefDashboardPage() {
  const { user, token, loading: authLoading, property } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<'orders' | 'menu' | 'completed'>('orders');
  const [menuSearch, setMenuSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [confirmDeleteDishId, setConfirmDeleteDishId] = useState<string | null>(null);

  // Dish Add / Edit Modal state
  const [dishModalOpen, setDishModalOpen] = useState(false);
  const [editingDish, setEditingDish] = useState<Dish | null>(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [dishError, setDishError] = useState('');

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<DishFormValues>({
    resolver: zodResolver(dishFormSchema) as any,
    defaultValues: {
      dishCode: '',
      categoryId: '',
      name: '',
      description: '',
      price: 180,
      prepTimeMinutes: 15,
      stockQuantity: 40,
      availability: 'AVAILABLE',
      imageUrl: '',
      isVeg: true,
      isSpecial: false,
    },
  });

  const watchedAvailability = watch('availability');

  const restaurantId =
    user && (user.role === 'CHEF' || user.role === 'MANAGER') && user.restaurantId
      ? user.restaurantId
      : '';

  const isKitchenAllowed = Boolean(
    user && (user.role === 'CHEF' || user.role === 'MANAGER') && restaurantId
  );

  const { data: propertyDetail } = useQuery<Restaurant>({
    queryKey: ['chef-property', restaurantId],
    enabled: Boolean(isKitchenAllowed && restaurantId),
    queryFn: async () => {
      const res = await api.get(`/restaurants/${restaurantId}`);
      return res.data.restaurant;
    },
  });

  const { data: menuData } = useQuery<{ categories: Category[]; dishes: Dish[] }>({
    queryKey: ['chef-menu', restaurantId],
    enabled: Boolean(isKitchenAllowed && restaurantId),
    refetchInterval: socketConnected ? false : 4000,
    queryFn: async () => {
      const res = await api.get(`/menu/${restaurantId}`);
      return { categories: res.data.categories, dishes: res.data.dishes };
    },
  });

  const { data: orders = [] } = useQuery<Order[]>({
    queryKey: ['chef-orders', restaurantId],
    enabled: Boolean(isKitchenAllowed && restaurantId),
    refetchInterval: socketConnected ? false : 4000,
    queryFn: async () => {
      const res = await api.get(`/orders/restaurant/${restaurantId}`);
      return res.data.orders;
    },
  });

  const { data: assistanceRequests = [] } = useQuery<AssistanceRequest[]>({
    queryKey: ['chef-assistance', restaurantId],
    enabled: Boolean(isKitchenAllowed && restaurantId),
    refetchInterval: socketConnected ? false : 5000,
    queryFn: async () => {
      const res = await api.get(`/assistance/restaurant/${restaurantId}`);
      return res.data.requests;
    },
  });

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 4000);
  }

  useEffect(() => {
    if (!user || !token || !restaurantId) return;
    const socket = getSocket();

    const joinKitchen = () => {
      setSocketConnected(true);
      socket.emit('join:kitchen', { restaurantId, token });
    };
    const onDisconnect = () => setSocketConnected(false);

    if (socket.connected) joinKitchen();
    socket.on('connect', joinKitchen);
    socket.on('disconnect', onDisconnect);

    const onOrderNew = (order: Order) => {
      queryClient.invalidateQueries({ queryKey: ['chef-orders', restaurantId] });
      showToast(`New Order ${order.orderId} from ${order.locationLabel}!`);
    };
    const onOrderUpdated = () => {
      queryClient.invalidateQueries({ queryKey: ['chef-orders', restaurantId] });
    };
    const onMenuUpdated = () => {
      queryClient.invalidateQueries({ queryKey: ['chef-menu', restaurantId] });
    };
    const onAssistance = (reqItem: AssistanceRequest) => {
      queryClient.invalidateQueries({ queryKey: ['chef-assistance', restaurantId] });
      showToast(`Staff request from ${reqItem.tableOrRoomId}: ${reqItem.requestType.replace(/_/g, ' ')}`);
    };

    socket.on('order:new', onOrderNew);
    socket.on('order:updated', onOrderUpdated);
    socket.on('menu:updated', onMenuUpdated);
    socket.on('assistance:new', onAssistance);
    socket.on('assistance:updated', onAssistance);

    return () => {
      socket.off('connect', joinKitchen);
      socket.off('disconnect', onDisconnect);
      socket.off('order:new', onOrderNew);
      socket.off('order:updated', onOrderUpdated);
      socket.off('menu:updated', onMenuUpdated);
      socket.off('assistance:new', onAssistance);
      socket.off('assistance:updated', onAssistance);
    };
  }, [user, token, restaurantId, queryClient]);

  const filteredDishes = useMemo(() => {
    const list = menuData?.dishes || [];
    if (!menuSearch.trim()) return list;
    const q = menuSearch.toLowerCase();
    return list.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.dishId.toLowerCase().includes(q) ||
        d.categoryName.toLowerCase().includes(q)
    );
  }, [menuData?.dishes, menuSearch]);

  if (authLoading) {
    return <div className="p-10 text-center text-sm text-slate-500">Checking credentials...</div>;
  }

  if (!user || !isKitchenAllowed) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center p-4">
        <div className="max-w-md rounded-3xl bg-white p-7 text-center shadow-lg ring-1 ring-slate-200">
          <ChefHat className="mx-auto h-12 w-12 text-amber-500" />
          <h2 className="mt-3 font-display text-xl font-extrabold text-slate-900">
            Chef Kitchen Access Required
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            {user?.role === 'DEVELOPER'
              ? 'Kitchen operations are managed by each property’s Manager and Chefs.'
              : 'Sign in with the email and password provided by your Property Manager, or submit a Chef access request.'}
          </p>
          {user?.role === 'DEVELOPER' ? (
            <Link
              to="/developer"
              className="mt-5 inline-block w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800"
            >
              Return to Developer Console
            </Link>
          ) : (
            <Link
              to="/chef/login?redirect=/chef"
              className="mt-5 inline-block w-full rounded-xl bg-amber-600 py-3 text-sm font-bold text-white hover:bg-amber-700"
            >
              Sign In to Chef Portal
            </Link>
          )}
        </div>
      </div>
    );
  }

  const dishes = menuData?.dishes || [];
  const categories = menuData?.categories || [];
  const activeOrders = orders.filter((o) => !['SERVED', 'CANCELLED'].includes(o.status));
  const completedOrders = orders.filter((o) => ['SERVED', 'CANCELLED'].includes(o.status));
  const openRequests = assistanceRequests.filter((r) => r.status !== 'RESOLVED');

  async function updateOrderStatus(orderId: string, status: OrderStatus) {
    try {
      await api.put(`/orders/${orderId}/status`, { status });
      queryClient.invalidateQueries({ queryKey: ['chef-orders', restaurantId] });
      if (status === 'CANCELLED') {
        queryClient.invalidateQueries({ queryKey: ['chef-menu', restaurantId] });
      }
      showToast(`Order ${orderId} marked ${status.replace(/_/g, ' ')}`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to update order status.'));
    }
  }

  async function quickAvailability(dish: Dish, availability: DishAvailability) {
    try {
      await api.put(`/menu/dish/${dish.dishId}/availability`, { availability });
      queryClient.invalidateQueries({ queryKey: ['chef-menu', restaurantId] });
      showToast(`${dish.name} marked ${availability.replace(/_/g, ' ')}`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to update availability.'));
    }
  }

  async function quickAdjustStock(dish: Dish, delta: number) {
    const nextStock = Math.max(0, dish.stockQuantity + delta);
    const nextAvail: DishAvailability =
      nextStock === 0
        ? 'UNAVAILABLE'
        : nextStock <= (dish.lowStockThreshold ?? 5)
        ? 'LIMITED_STOCK'
        : 'AVAILABLE';
    try {
      await api.put(`/menu/dish/${dish.dishId}/availability`, {
        availability: nextAvail,
        stockQuantity: nextStock,
      });
      queryClient.invalidateQueries({ queryKey: ['chef-menu', restaurantId] });
      showToast(`${dish.name} stock updated to ${nextStock}`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to adjust stock.'));
    }
  }

  function openAddModal() {
    setEditingDish(null);
    setDishError('');
    reset({
      dishCode: '',
      categoryId: categories[0]?.categoryId || '',
      name: '',
      description: '',
      price: 180,
      prepTimeMinutes: 15,
      stockQuantity: 40,
      availability: 'AVAILABLE',
      imageUrl: '',
      isVeg: true,
      isSpecial: false,
    });
    setDishModalOpen(true);
  }

  function openEditModal(dish: Dish) {
    setEditingDish(dish);
    setDishError('');
    reset({
      dishCode: dish.dishId,
      categoryId: dish.categoryId,
      name: dish.name,
      description: dish.description,
      price: dish.price,
      prepTimeMinutes: dish.prepTimeMinutes,
      stockQuantity: dish.stockQuantity,
      availability: dish.availability,
      imageUrl: dish.imageUrl,
      isVeg: dish.isVeg,
      isSpecial: dish.isSpecial,
    });
    setDishModalOpen(true);
  }

  async function handleImageUpload(file: File) {
    setUploadingImg(true);
    setDishError('');
    try {
      const formData = new FormData();
      formData.append('image', file);
      const res = await api.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setValue('imageUrl', res.data.url);
    } catch (err) {
      setDishError(getErrorMessage(err, 'Image upload failed.'));
    } finally {
      setUploadingImg(false);
    }
  }

  async function onSaveDish(values: DishFormValues) {
    setDishError('');
    try {
      const payload = {
        restaurantId,
        categoryId: values.categoryId,
        name: values.name.trim(),
        description: values.description.trim(),
        price: Number(values.price),
        prepTimeMinutes: Number(values.prepTimeMinutes),
        stockQuantity: Number(values.stockQuantity),
        availability: values.availability,
        imageUrl: values.imageUrl.trim(),
        isVeg: values.isVeg,
        isSpecial: values.isSpecial,
      };

      if (editingDish) {
        await api.put(`/menu/dish/${editingDish.id ?? editingDish.dishId}`, {
          ...payload,
          dishCode: values.dishCode.trim().toUpperCase() || editingDish.dishId,
        });
        showToast(`Updated ${values.dishCode.toUpperCase() || editingDish.dishId} (${values.name})!`);
      } else {
        await api.post('/menu/dish', {
          ...payload,
          dishCode: values.dishCode.trim() ? values.dishCode.trim().toUpperCase() : undefined,
        });
        showToast(`Added new dish "${values.name}" to live menu!`);
      }
      queryClient.invalidateQueries({ queryKey: ['chef-menu', restaurantId] });
      setDishModalOpen(false);
    } catch (err) {
      setDishError(getErrorMessage(err, 'Could not save dish.'));
    }
  }

  async function handleDeleteDish(dish: Dish) {
    try {
      await api.delete(`/menu/dish/${dish.dishId}`);
      setConfirmDeleteDishId(null);
      queryClient.invalidateQueries({ queryKey: ['chef-menu', restaurantId] });
      showToast(`Deleted ${dish.name} (${dish.dishId}).`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete dish.'));
    }
  }

  async function updateAssistanceStatus(requestId: string, status: 'ACKNOWLEDGED' | 'RESOLVED') {
    await api.put(`/assistance/${requestId}/status`, { status });
    queryClient.invalidateQueries({ queryKey: ['chef-assistance', restaurantId] });
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {toast && (
        <div className="fixed right-4 bottom-4 z-50 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <ChefHat className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl font-extrabold text-slate-900">
                {propertyDetail?.name || property?.name || 'Kitchen Control'}
              </h1>
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">
                {user.role === 'MANAGER' ? `Manager: ${user.name}` : `Chef: ${user.name}`}
              </span>
            </div>
            <p className="flex items-center gap-2 text-xs text-slate-500">
              <span>Live kitchen orders, menu stock &amp; guest requests</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <Wifi className={`h-3 w-3 ${socketConnected ? 'text-emerald-500' : 'text-amber-500'}`} />
                {socketConnected ? 'Socket Live' : 'Auto-Polling'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to={`/menu/${restaurantId}/TABLE05`}
            className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Preview Customer Menu →
          </Link>

          <button
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-orange-700"
          >
            <Plus className="h-4 w-4" />
            Add New Dish
          </button>
        </div>
      </div>

      {/* Staff Assistance Alerts */}
      {openRequests.length > 0 && (
        <div className="rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200 space-y-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-800">
            <Bell className="h-4 w-4 animate-bounce text-amber-600" />
            Live Customer Assistance Requests ({openRequests.length})
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {openRequests.map((reqItem) => (
              <div
                key={reqItem.requestId}
                className="flex items-center justify-between gap-2 rounded-xl bg-white p-3 text-xs ring-1 ring-amber-200"
              >
                <div>
                  <p className="font-bold text-slate-900">
                    {reqItem.tableOrRoomId} · {reqItem.requestType.replace(/_/g, ' ')}
                  </p>
                  {reqItem.message && <p className="text-slate-600">{reqItem.message}</p>}
                </div>
                <div className="flex gap-1">
                  {reqItem.status === 'OPEN' && (
                    <button
                      onClick={() => updateAssistanceStatus(reqItem.requestId, 'ACKNOWLEDGED')}
                      className="rounded-lg bg-amber-100 px-2.5 py-1 font-bold text-amber-800 hover:bg-amber-200"
                    >
                      Accept Request
                    </button>
                  )}
                  <button
                    onClick={() => updateAssistanceStatus(reqItem.requestId, 'RESOLVED')}
                    className="rounded-lg bg-emerald-100 px-2.5 py-1 font-bold text-emerald-800 hover:bg-emerald-200"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'orders' as const, label: `Incoming & Active Orders (${activeOrders.length})` },
            { id: 'menu' as const, label: `Manage Menu & Stock (${dishes.length})` },
            { id: 'completed' as const, label: `Completed Orders (${completedOrders.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition ${
                activeTab === tab.id
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'menu' && (
          <div className="relative min-w-[220px]">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              value={menuSearch}
              onChange={(e) => setMenuSearch(e.target.value)}
              placeholder="Filter dishes or codes..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs outline-none focus:border-orange-500"
            />
          </div>
        )}
      </div>

      {/* Active Orders Tab */}
      {activeTab === 'orders' && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {activeOrders.length === 0 ? (
            <div className="col-span-full rounded-2xl bg-white p-12 text-center ring-1 ring-slate-200">
              <Utensils className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-600">
                No active kitchen orders right now.
              </p>
            </div>
          ) : (
            activeOrders.map((ord) => (
              <div
                key={ord.orderId}
                className="flex flex-col justify-between rounded-2xl bg-white p-5 shadow-xs ring-1 ring-slate-200 space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-orange-600">
                        {ord.locationLabel} ({ord.tableOrRoomId})
                      </span>
                      <h3 className="font-display text-base font-extrabold text-slate-900">
                        {ord.orderId}
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        {ord.customerName} ·{' '}
                        {new Date(ord.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <OrderStatusBadge status={ord.status} />
                  </div>

                  <div className="rounded-xl bg-slate-50 p-3 text-xs space-y-1.5">
                    {ord.items.map((it, idx) => (
                      <div key={idx} className="flex justify-between font-medium text-slate-800">
                        <span>
                          {it.quantity} × {it.dishName}
                        </span>
                        <span>₹{it.lineTotal.toFixed(0)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between border-t border-slate-200 pt-1.5 font-extrabold text-slate-900">
                      <span>
                        {ord.paymentMethod} ({ord.paymentStatus})
                      </span>
                      <span>₹{ord.totalAmount.toFixed(2)}</span>
                    </div>
                  </div>

                  {ord.notes && (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                      Note: {ord.notes}
                    </p>
                  )}

                  <p className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Clock className="h-3.5 w-3.5" /> Est. {ord.estimatedPrepMinutes} mins
                  </p>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  {ord.status === 'ORDER_PLACED' && (
                    <>
                      <button
                        onClick={() => updateOrderStatus(ord.orderId, 'ACCEPTED')}
                        className="flex-1 rounded-xl bg-indigo-600 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                      >
                        Accept Order
                      </button>
                      <button
                        onClick={() => updateOrderStatus(ord.orderId, 'CANCELLED')}
                        className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {ord.status === 'ACCEPTED' && (
                    <>
                      <button
                        onClick={() => updateOrderStatus(ord.orderId, 'PREPARING')}
                        className="flex-1 rounded-xl bg-amber-500 py-2 text-xs font-bold text-white hover:bg-amber-600"
                      >
                        Start Preparing
                      </button>
                      <button
                        onClick={() => updateOrderStatus(ord.orderId, 'CANCELLED')}
                        className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                  {ord.status === 'PREPARING' && (
                    <button
                      onClick={() => updateOrderStatus(ord.orderId, 'READY_TO_SERVE')}
                      className="flex-1 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      Mark Ready to Serve
                    </button>
                  )}
                  {ord.status === 'READY_TO_SERVE' && (
                    <button
                      onClick={() => updateOrderStatus(ord.orderId, 'SERVED')}
                      className="flex-1 rounded-xl bg-slate-900 py-2 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      Mark Served
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Menu Management Table Tab */}
      {activeTab === 'menu' && (
        <div className="overflow-hidden rounded-2xl bg-white shadow-xs ring-1 ring-slate-200">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">Code / DB ID</th>
                  <th className="px-4 py-3.5">Dish</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5">Price</th>
                  <th className="px-4 py-3.5">Prep</th>
                  <th className="px-4 py-3.5">Stock Control</th>
                  <th className="px-4 py-3.5">Instant Availability</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDishes.map((dish) => (
                  <tr key={dish.id ?? dish.dishId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs font-bold text-slate-800">
                        {dish.dishId}
                      </span>
                      {dish.id && (
                        <p className="text-[10px] text-slate-400">DB #{dish.id}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={
                            resolveMediaUrl(dish.imageUrl) ||
                            'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=200&q=60'
                          }
                          alt={dish.name}
                          className="h-10 w-10 rounded-lg object-cover bg-slate-100"
                        />
                        <div>
                          <p className="font-bold text-slate-900">{dish.name}</p>
                          <AvailabilityBadge
                            availability={dish.availability}
                            stockQuantity={dish.stockQuantity}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-600">
                      {dish.categoryName}
                    </td>
                    <td className="px-4 py-3 font-extrabold text-slate-900">₹{dish.price}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{dish.prepTimeMinutes}m</td>
                    <td className="px-4 py-3">
                      <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
                        <button
                          type="button"
                          onClick={() => quickAdjustStock(dish, -1)}
                          className="rounded-lg p-1 text-slate-600 hover:bg-white"
                          title="Decrease stock by 1"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="min-w-[28px] text-center text-xs font-extrabold text-slate-800">
                          {dish.stockQuantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => quickAdjustStock(dish, 1)}
                          className="rounded-lg p-1 text-slate-600 hover:bg-white"
                          title="Increase stock by 1"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => quickAdjustStock(dish, 10)}
                          className="rounded-lg bg-white px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-slate-200 hover:bg-indigo-50"
                          title="Restock +10"
                        >
                          +10
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        <button
                          onClick={() => quickAvailability(dish, 'AVAILABLE')}
                          className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                            dish.availability === 'AVAILABLE'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          Available
                        </button>
                        <button
                          onClick={() => quickAvailability(dish, 'LIMITED_STOCK')}
                          className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                            dish.availability === 'LIMITED_STOCK'
                              ? 'bg-amber-500 text-white'
                              : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                          }`}
                        >
                          Limited
                        </button>
                        <button
                          onClick={() => quickAvailability(dish, 'UNAVAILABLE')}
                          className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                            dish.availability === 'UNAVAILABLE'
                              ? 'bg-rose-600 text-white'
                              : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                          }`}
                        >
                          Unavailable
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openEditModal(dish)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          title="Edit Dish"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        {confirmDeleteDishId === dish.dishId ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => handleDeleteDish(dish)}
                              className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-700"
                            >
                              Confirm
                            </button>
                            <button
                              onClick={() => setConfirmDeleteDishId(null)}
                              className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-slate-100"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteDishId(dish.dishId)}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                            title="Delete Dish"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Completed Orders Tab */}
      {activeTab === 'completed' && (
        <div className="overflow-hidden rounded-2xl bg-white shadow-xs ring-1 ring-slate-200">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Order ID</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {completedOrders.map((ord) => (
                  <tr key={ord.orderId}>
                    <td className="px-4 py-3 font-bold text-slate-900">{ord.orderId}</td>
                    <td className="px-4 py-3 text-slate-600">{ord.locationLabel}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {ord.items.map((i) => `${i.quantity}× ${i.dishName}`).join(', ')}
                    </td>
                    <td className="px-4 py-3 font-bold">₹{ord.totalAmount.toFixed(2)}</td>
                    <td className="px-4 py-3 text-xs">
                      {ord.paymentMethod} · {ord.paymentStatus}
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
      )}

      {/* Add / Edit Dish Modal (React Hook Form + Zod + Editable Dish Code) */}
      {dishModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900">
                  {editingDish ? `Edit Dish · ${editingDish.dishId}` : 'Add New Menu Item'}
                </h2>
                {editingDish?.id && (
                  <p className="text-[11px] text-slate-500">
                    Permanent DB ID #{editingDish.id} · Dish code is uniquely editable
                  </p>
                )}
              </div>
              <button
                onClick={() => setDishModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit(onSaveDish)} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Dish Code {editingDish ? '(Editable)' : '(Optional, e.g. FOOD112)'}
                  </label>
                  <input
                    {...register('dishCode')}
                    placeholder="Auto-generated if empty"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono uppercase"
                  />
                  {errors.dishCode && (
                    <p className="mt-1 text-[11px] text-rose-600">{errors.dishCode.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Category</label>
                  <select
                    {...register('categoryId')}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-semibold"
                  >
                    {categories.map((c) => (
                      <option key={c.categoryId} value={c.categoryId}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Dish Name</label>
                <input
                  {...register('name')}
                  placeholder="e.g., Paneer Butter Masala"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
                {errors.name && (
                  <p className="mt-1 text-[11px] text-rose-600">{errors.name.message}</p>
                )}
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Description</label>
                <textarea
                  rows={2}
                  {...register('description')}
                  placeholder="Ingredients, taste profile, serving notes..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Price (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    {...register('price')}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Prep Time (min)</label>
                  <input
                    type="number"
                    min="1"
                    {...register('prepTimeMinutes')}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Stock Qty</label>
                  <input
                    type="number"
                    min="0"
                    {...register('stockQuantity')}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Availability Status</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'AVAILABLE', label: 'Available', icon: Check },
                      { id: 'LIMITED_STOCK', label: 'Limited Stock', icon: Clock },
                      { id: 'UNAVAILABLE', label: 'Unavailable', icon: XCircle },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setValue('availability', opt.id)}
                        className={`flex items-center justify-center gap-1 rounded-xl border py-2 font-bold ${
                          watchedAvailability === opt.id
                            ? 'border-orange-600 bg-orange-50 text-orange-700'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Dish Photo (Upload or Image URL)
                </label>
                <div className="flex gap-2">
                  <input
                    {...register('imageUrl')}
                    placeholder="https://... or upload an image file"
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 font-bold text-slate-700 hover:bg-slate-200">
                    <ImagePlus className="h-4 w-4" />
                    {uploadingImg ? 'Uploading...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleImageUpload(file);
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="flex items-center gap-5 pt-1">
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    {...register('isVeg')}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  Vegetarian
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    {...register('isSpecial')}
                    className="h-4 w-4 accent-amber-500"
                  />
                  Chef Special
                </label>
              </div>

              {dishError && (
                <div className="rounded-xl bg-rose-50 p-3 font-medium text-rose-700 ring-1 ring-rose-200">
                  {dishError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {isSubmitting
                  ? 'Saving...'
                  : editingDish
                  ? `Update ${editingDish.dishId} (No Duplicate)`
                  : 'Create Dish'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
