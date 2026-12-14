export type UserRole = 'DEVELOPER' | 'MANAGER' | 'CHEF' | 'CUSTOMER';

export interface AuthUser {
  userId: string;
  loginId?: string | null;
  name: string;
  email: string;
  role: UserRole;
  restaurantId: string | null;
  isDeveloper?: boolean;
  phone?: string;
  approvalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export interface PropertySummary {
  restaurantId: string;
  name: string;
  type: 'RESTAURANT' | 'HOTEL' | 'HOSTEL' | 'CAFETERIA';
  isOpen: boolean;
  platformActive: boolean;
}

export interface PlatformSettings {
  siteBrandName: string;
  supportBanner: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  allowCustomerRegistration: boolean;
  allowPublicDirectory: boolean;
  razorpayGlobalEnabled: boolean;
  cashGlobalEnabled: boolean;
  defaultTaxRate: number;
  defaultServiceChargeRate: number;
  updatedAt?: string;
}

export interface ManagerAccount {
  userId: string;
  loginId: string | null;
  name: string;
  email: string;
  phone: string;
  restaurantId: string | null;
  propertyName: string | null;
  propertyType: 'RESTAURANT' | 'HOTEL' | 'HOSTEL' | 'CAFETERIA' | null;
  propertyIsOpen: boolean | null;
  propertyPlatformActive: boolean | null;
  isActive: boolean;
  createdAt: string;
}

export interface Restaurant {
  restaurantId: string;
  name: string;
  type: 'RESTAURANT' | 'HOTEL' | 'HOSTEL' | 'CAFETERIA';
  description: string;
  address: string;
  phone: string;
  ownerId?: string;
  openingTime: string;
  closingTime: string;
  isOpen: boolean;
  platformActive?: boolean;
  currency: string;
  logoUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type PaymentMethod =
  | 'GPAY'
  | 'PAYTM'
  | 'PHONEPE'
  | 'UPI'
  | 'CARD'
  | 'RAZORPAY'
  | 'CASH';

export interface RestaurantSettings {
  razorpayEnabled: boolean;
  razorpayKeyId: string;
  upiId?: string;
  cashEnabled: boolean;
  taxRate: number;
  serviceChargeRate: number;
  autoAcceptOrders?: boolean;
}

export interface Category {
  categoryId: string;
  name: string;
  slug: string;
  displayOrder: number;
  icon: string;
}

export type DishAvailability = 'AVAILABLE' | 'UNAVAILABLE' | 'LIMITED_STOCK';

export interface Dish {
  id?: number;
  dishId: string;
  dishCode?: string;
  restaurantId: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description: string;
  price: number;
  prepTimeMinutes: number;
  imageUrl: string;
  availability: DishAvailability;
  stockQuantity: number;
  lowStockThreshold?: number;
  avgRating?: number | null;
  reviewCount?: number;
  isVeg: boolean;
  isSpecial: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface TableItem {
  tableId: string;
  tableNumber: string;
  label: string;
  capacity: number;
  zone: string;
  isActive: boolean;
}

export interface RoomItem {
  roomId: string;
  roomNumber: string;
  label: string;
  floor: string;
  hostelBlock: string;
  isActive: boolean;
}

export interface QrCodeItem {
  qrId: string;
  restaurantId: string;
  targetType: 'TABLE' | 'ROOM';
  targetId: string;
  targetLabel: string;
  targetUrl: string;
  fullUrl?: string;
  qrDataUrl: string;
  scanCount: number;
  createdAt: string;
}

export interface PublicTunnelState {
  status: 'stopped' | 'starting' | 'active' | 'error';
  publicUrl: string | null;
  targetUrl: string | null;
  error: string | null;
  startedAt: string | null;
}

export interface QrNetworkInfo {
  recommendedBaseUrl: string;
  lanUrls: string[];
  hasLanAccess: boolean;
  isPublicInternetReachable: boolean;
  savedPublicBaseUrl?: string;
  tunnel?: PublicTunnelState;
  configuredFrontendUrl: string;
}

export interface RazorpaySessionPayload {
  razorpayOrderId: string;
  keyId: string;
  amountPaise: number;
  currency: string;
  mode: 'live' | 'demo';
  paymentMethod?: PaymentMethod;
  upiId?: string;
  upiIntentUrl?: string;
  upiQrDataUrl?: string;
}

export type OrderStatus =
  | 'ORDER_PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY_TO_SERVE'
  | 'SERVED'
  | 'CANCELLED';

export interface OrderItem {
  dishDbId?: number | null;
  dishId: string | null;
  dishName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  prepTimeMinutes: number;
}

export interface Order {
  orderId: string;
  restaurantId: string;
  tableOrRoomId: string;
  locationType: 'TABLE' | 'ROOM';
  locationLabel: string;
  customerId?: string | null;
  customerName: string;
  customerPhone?: string;
  notes?: string;
  subtotal: number;
  taxAmount: number;
  serviceChargeAmount?: number;
  totalAmount: number;
  estimatedPrepMinutes: number;
  prepNote?: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  payment?: {
    paymentId: string;
    method: string;
    amount: number;
    status: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
  };
}

export interface PaymentRecord {
  paymentId: string;
  orderId: string;
  restaurantId: string;
  method: PaymentMethod;
  amount: number;
  currency: string;
  status: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  customerName: string;
  locationLabel: string;
  orderStatus: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewItem {
  reviewId: string;
  restaurantId: string;
  orderId?: string | null;
  dishId?: string | null;
  dishName?: string | null;
  customerName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface AssistanceRequest {
  requestId: string;
  restaurantId: string;
  tableOrRoomId: string;
  requestType: 'WAITER_ASSISTANCE' | 'WATER_REFILL' | 'BILL_REQUEST' | 'CLEANING' | 'OTHER';
  message: string;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  createdAt: string;
  updatedAt: string;
}

export interface LocationInfo {
  verified: boolean;
  type: 'TABLE' | 'ROOM';
  id: string;
  label: string;
  detail: string;
}

export interface DeveloperPropertyRow {
  restaurantId: string;
  name: string;
  type: 'RESTAURANT' | 'HOTEL' | 'HOSTEL' | 'CAFETERIA';
  address: string;
  phone: string;
  isOpen: boolean;
  platformActive: boolean;
  openingTime: string;
  closingTime: string;
  managerAccessCode: string;
  ownerId: string | null;
  manager: {
    userId: string;
    loginId?: string | null;
    name: string;
    email: string;
    isDeveloper: boolean;
  } | null;
  tableCount: number;
  roomCount: number;
  dishCount: number;
  qrCount: number;
  orderCount: number;
  revenue: number;
  activeManagers: number;
  activeChefs: number;
  createdAt: string;
}

export interface DeveloperOverviewResponse {
  summary: {
    totalProperties: number;
    activeProperties: number;
    openProperties: number;
    claimedProperties: number;
    typeBreakdown: Record<string, number>;
    managers: { total: number; active: number };
    chefs: { total: number; active: number };
    customers: { total: number; active: number };
    totalOrders: number;
    totalRevenue: number;
    paidRevenue: number;
    todayRevenue: number;
  };
  properties: DeveloperPropertyRow[];
  platformSettings: PlatformSettings;
}
