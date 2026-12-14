-- SmartServe AI PostgreSQL Schema
-- Multi-restaurant SaaS QR-based ordering & kitchen management platform
-- Synchronized with backend/prisma/schema.prisma

CREATE TABLE IF NOT EXISTS restaurants (
  id SERIAL PRIMARY KEY,
  restaurant_id VARCHAR(32) UNIQUE NOT NULL,
  name VARCHAR(150) NOT NULL,
  type VARCHAR(32) NOT NULL DEFAULT 'RESTAURANT' CHECK (type IN ('RESTAURANT', 'HOTEL', 'HOSTEL', 'CAFETERIA')),
  description TEXT DEFAULT '',
  address TEXT DEFAULT '',
  phone VARCHAR(30) DEFAULT '',
  owner_id VARCHAR(32),
  opening_time VARCHAR(10) NOT NULL DEFAULT '07:00',
  closing_time VARCHAR(10) NOT NULL DEFAULT '23:00',
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  manager_access_code VARCHAR(32) DEFAULT '',
  platform_active BOOLEAN NOT NULL DEFAULT TRUE,
  logo_url TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(32) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  login_id VARCHAR(64) UNIQUE,
  role VARCHAR(20) NOT NULL CHECK (role IN ('DEVELOPER', 'MANAGER', 'CHEF', 'CUSTOMER')),
  restaurant_id VARCHAR(32) REFERENCES restaurants(restaurant_id) ON DELETE SET NULL,
  phone VARCHAR(30) DEFAULT '',
  is_developer BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  approval_status VARCHAR(20) NOT NULL DEFAULT 'APPROVED' CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_by VARCHAR(32),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS restaurant_settings (
  id SERIAL PRIMARY KEY,
  restaurant_id VARCHAR(32) UNIQUE NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
  razorpay_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  razorpay_key_id VARCHAR(120) DEFAULT '',
  razorpay_key_secret VARCHAR(160) DEFAULT '',
  cash_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  upi_id VARCHAR(120) DEFAULT '',
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  service_charge_rate NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  auto_accept_orders BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tables (
  id SERIAL PRIMARY KEY,
  table_id VARCHAR(32) UNIQUE NOT NULL,
  restaurant_id VARCHAR(32) NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
  table_number VARCHAR(32) NOT NULL,
  label VARCHAR(80) NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 4,
  zone VARCHAR(60) DEFAULT 'Main Dining',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (restaurant_id, table_number)
);

CREATE TABLE IF NOT EXISTS rooms (
  id SERIAL PRIMARY KEY,
  room_id VARCHAR(32) UNIQUE NOT NULL,
  restaurant_id VARCHAR(32) NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
  room_number VARCHAR(32) NOT NULL,
  label VARCHAR(80) NOT NULL,
  floor VARCHAR(30) DEFAULT '1st Floor',
  hostel_block VARCHAR(60) DEFAULT 'Block A',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (restaurant_id, room_number)
);

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  category_id VARCHAR(32) UNIQUE NOT NULL,
  restaurant_id VARCHAR(32) NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  slug VARCHAR(80) NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  icon VARCHAR(40) DEFAULT 'utensils',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (restaurant_id, slug)
);

CREATE TABLE IF NOT EXISTS dishes (
  id SERIAL PRIMARY KEY,
  dish_id VARCHAR(32) UNIQUE NOT NULL,
  restaurant_id VARCHAR(32) NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
  category_id VARCHAR(32) NOT NULL REFERENCES categories(category_id) ON DELETE RESTRICT,
  name VARCHAR(150) NOT NULL,
  description TEXT DEFAULT '',
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  prep_time_minutes INTEGER NOT NULL DEFAULT 15 CHECK (prep_time_minutes >= 1),
  image_url TEXT DEFAULT '',
  availability VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE' CHECK (availability IN ('AVAILABLE', 'UNAVAILABLE', 'LIMITED_STOCK')),
  stock_quantity INTEGER NOT NULL DEFAULT 50 CHECK (stock_quantity >= 0),
  is_veg BOOLEAN NOT NULL DEFAULT TRUE,
  is_special BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory (
  id SERIAL PRIMARY KEY,
  inventory_id VARCHAR(32) UNIQUE NOT NULL,
  restaurant_id VARCHAR(32) NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
  dish_db_id INTEGER UNIQUE NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 50 CHECK (quantity >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  unit VARCHAR(30) NOT NULL DEFAULT 'servings',
  last_restocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_id VARCHAR(32) UNIQUE NOT NULL,
  restaurant_id VARCHAR(32) NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
  table_or_room_id VARCHAR(32) NOT NULL,
  location_type VARCHAR(10) NOT NULL DEFAULT 'TABLE' CHECK (location_type IN ('TABLE', 'ROOM')),
  location_label VARCHAR(80) DEFAULT '',
  customer_id VARCHAR(32) REFERENCES users(user_id) ON DELETE SET NULL,
  customer_name VARCHAR(120) DEFAULT 'Guest',
  customer_phone VARCHAR(30) DEFAULT '',
  notes TEXT DEFAULT '',
  subtotal NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  tax_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  service_charge_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  total_amount NUMERIC(10,2) NOT NULL CHECK (total_amount >= 0),
  estimated_prep_minutes INTEGER NOT NULL DEFAULT 15,
  status VARCHAR(24) NOT NULL DEFAULT 'ORDER_PLACED' CHECK (status IN ('ORDER_PLACED', 'ACCEPTED', 'PREPARING', 'READY_TO_SERVE', 'SERVED', 'CANCELLED')),
  payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH' CHECK (payment_method IN ('GPAY', 'PAYTM', 'PHONEPE', 'UPI', 'CARD', 'RAZORPAY', 'CASH')),
  payment_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
  idempotency_key VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (restaurant_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id VARCHAR(32) NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
  dish_db_id INTEGER REFERENCES dishes(id) ON DELETE SET NULL,
  dish_id VARCHAR(32),
  dish_name VARCHAR(150) NOT NULL,
  unit_price NUMERIC(10,2) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_total NUMERIC(10,2) NOT NULL,
  prep_time_minutes INTEGER NOT NULL DEFAULT 15,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  payment_id VARCHAR(32) UNIQUE NOT NULL,
  order_id VARCHAR(32) NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
  restaurant_id VARCHAR(32) NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
  method VARCHAR(20) NOT NULL CHECK (method IN ('GPAY', 'PAYTM', 'PHONEPE', 'UPI', 'CARD', 'RAZORPAY', 'CASH')),
  amount NUMERIC(10,2) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
  razorpay_order_id VARCHAR(120),
  razorpay_payment_id VARCHAR(120),
  razorpay_signature VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS qr_codes (
  id SERIAL PRIMARY KEY,
  qr_id VARCHAR(32) UNIQUE NOT NULL,
  restaurant_id VARCHAR(32) NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
  target_type VARCHAR(10) NOT NULL CHECK (target_type IN ('TABLE', 'ROOM')),
  target_id VARCHAR(32) NOT NULL,
  target_label VARCHAR(80) NOT NULL,
  target_url TEXT NOT NULL,
  qr_data_url TEXT NOT NULL,
  scan_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (restaurant_id, target_id)
);

CREATE TABLE IF NOT EXISTS reviews (
  id SERIAL PRIMARY KEY,
  review_id VARCHAR(32) UNIQUE NOT NULL,
  restaurant_id VARCHAR(32) NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
  order_id VARCHAR(32) REFERENCES orders(order_id) ON DELETE SET NULL,
  dish_db_id INTEGER REFERENCES dishes(id) ON DELETE CASCADE,
  customer_id VARCHAR(32) REFERENCES users(user_id) ON DELETE SET NULL,
  customer_name VARCHAR(120) NOT NULL DEFAULT 'Guest',
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assistance_requests (
  id SERIAL PRIMARY KEY,
  request_id VARCHAR(32) UNIQUE NOT NULL,
  restaurant_id VARCHAR(32) NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
  table_or_room_id VARCHAR(32) NOT NULL,
  request_type VARCHAR(40) NOT NULL DEFAULT 'WAITER_ASSISTANCE',
  message TEXT DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_config (
  key VARCHAR(64) PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  site_brand_name VARCHAR(120) NOT NULL DEFAULT 'SmartServe AI',
  support_banner TEXT NOT NULL DEFAULT '',
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_message TEXT NOT NULL DEFAULT 'Scheduled platform maintenance in progress.',
  allow_customer_registration BOOLEAN NOT NULL DEFAULT TRUE,
  allow_public_directory BOOLEAN NOT NULL DEFAULT TRUE,
  razorpay_global_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  cash_global_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  default_tax_rate NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  default_service_charge_rate NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safe incremental migrations for pre-existing local databases
ALTER TABLE users ADD COLUMN IF NOT EXISTS login_id VARCHAR(64) UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS approval_status VARCHAR(20) NOT NULL DEFAULT 'APPROVED';
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_by VARCHAR(32);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
UPDATE users SET role = CASE WHEN is_developer = TRUE THEN 'DEVELOPER' ELSE 'MANAGER' END WHERE role = 'ADMIN';
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('DEVELOPER', 'MANAGER', 'CHEF', 'CUSTOMER'));
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_approval_status_check;
ALTER TABLE users ADD CONSTRAINT users_approval_status_check CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED'));
ALTER TABLE orders ADD COLUMN IF NOT EXISTS service_charge_amount NUMERIC(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS dish_db_id INTEGER REFERENCES dishes(id) ON DELETE SET NULL;
ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_dish_id_fkey;
ALTER TABLE restaurant_settings ADD COLUMN IF NOT EXISTS upi_id VARCHAR(120) DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_developer BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS manager_access_code VARCHAR(32) DEFAULT '';
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS platform_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_method_check CHECK (payment_method IN ('GPAY', 'PAYTM', 'PHONEPE', 'UPI', 'CARD', 'RAZORPAY', 'CASH'));
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_method_check;
ALTER TABLE payments ADD CONSTRAINT payments_method_check CHECK (method IN ('GPAY', 'PAYTM', 'PHONEPE', 'UPI', 'CARD', 'RAZORPAY', 'CASH'));

-- Indexes
CREATE INDEX IF NOT EXISTS idx_restaurants_owner ON restaurants(owner_id);
CREATE INDEX IF NOT EXISTS idx_users_restaurant_role ON users(restaurant_id, role);
CREATE INDEX IF NOT EXISTS idx_tables_restaurant ON tables(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_rooms_restaurant ON rooms(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_categories_restaurant ON categories(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_dishes_category ON dishes(category_id);
CREATE INDEX IF NOT EXISTS idx_inventory_restaurant ON inventory(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant_created ON orders(restaurant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_table ON orders(restaurant_id, table_or_room_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_restaurant ON payments(restaurant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS idx_qr_codes_target ON qr_codes(target_id);
CREATE INDEX IF NOT EXISTS idx_reviews_restaurant ON reviews(restaurant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_dish ON reviews(dish_db_id);
CREATE INDEX IF NOT EXISTS idx_assistance_restaurant ON assistance_requests(restaurant_id, created_at DESC);
