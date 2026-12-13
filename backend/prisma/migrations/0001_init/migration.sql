-- SmartServe AI Initial PostgreSQL Migration
-- Generated from backend/prisma/schema.prisma

CREATE TABLE IF NOT EXISTS "restaurants" (
    "id" SERIAL NOT NULL,
    "restaurant_id" VARCHAR(32) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "type" VARCHAR(32) NOT NULL DEFAULT 'RESTAURANT',
    "description" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "phone" VARCHAR(30) NOT NULL DEFAULT '',
    "owner_id" VARCHAR(32),
    "opening_time" VARCHAR(10) NOT NULL DEFAULT '07:00',
    "closing_time" VARCHAR(10) NOT NULL DEFAULT '23:00',
    "is_open" BOOLEAN NOT NULL DEFAULT true,
    "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
    "logo_url" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "restaurants_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "users" (
    "id" SERIAL NOT NULL,
    "user_id" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(160) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" VARCHAR(20) NOT NULL,
    "restaurant_id" VARCHAR(32),
    "phone" VARCHAR(30) NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "restaurant_settings" (
    "id" SERIAL NOT NULL,
    "restaurant_id" VARCHAR(32) NOT NULL,
    "razorpay_enabled" BOOLEAN NOT NULL DEFAULT true,
    "razorpay_key_id" VARCHAR(120) NOT NULL DEFAULT '',
    "razorpay_key_secret" VARCHAR(160) NOT NULL DEFAULT '',
    "cash_enabled" BOOLEAN NOT NULL DEFAULT true,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 5.00,
    "service_charge_rate" DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    "auto_accept_orders" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "restaurant_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "tables" (
    "id" SERIAL NOT NULL,
    "table_id" VARCHAR(32) NOT NULL,
    "restaurant_id" VARCHAR(32) NOT NULL,
    "table_number" VARCHAR(32) NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "capacity" INTEGER NOT NULL DEFAULT 4,
    "zone" VARCHAR(60) NOT NULL DEFAULT 'Main Dining',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tables_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "rooms" (
    "id" SERIAL NOT NULL,
    "room_id" VARCHAR(32) NOT NULL,
    "restaurant_id" VARCHAR(32) NOT NULL,
    "room_number" VARCHAR(32) NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "floor" VARCHAR(30) NOT NULL DEFAULT '1st Floor',
    "hostel_block" VARCHAR(60) NOT NULL DEFAULT 'Block A',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "categories" (
    "id" SERIAL NOT NULL,
    "category_id" VARCHAR(32) NOT NULL,
    "restaurant_id" VARCHAR(32) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "icon" VARCHAR(40) NOT NULL DEFAULT 'utensils',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "dishes" (
    "id" SERIAL NOT NULL,
    "dish_id" VARCHAR(32) NOT NULL,
    "restaurant_id" VARCHAR(32) NOT NULL,
    "category_id" VARCHAR(32) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "price" DECIMAL(10,2) NOT NULL,
    "prep_time_minutes" INTEGER NOT NULL DEFAULT 15,
    "image_url" TEXT NOT NULL DEFAULT '',
    "availability" VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
    "stock_quantity" INTEGER NOT NULL DEFAULT 50,
    "is_veg" BOOLEAN NOT NULL DEFAULT true,
    "is_special" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dishes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "inventory" (
    "id" SERIAL NOT NULL,
    "inventory_id" VARCHAR(32) NOT NULL,
    "restaurant_id" VARCHAR(32) NOT NULL,
    "dish_db_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 50,
    "low_stock_threshold" INTEGER NOT NULL DEFAULT 5,
    "unit" VARCHAR(30) NOT NULL DEFAULT 'servings',
    "last_restocked_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "orders" (
    "id" SERIAL NOT NULL,
    "order_id" VARCHAR(32) NOT NULL,
    "restaurant_id" VARCHAR(32) NOT NULL,
    "table_or_room_id" VARCHAR(32) NOT NULL,
    "location_type" VARCHAR(10) NOT NULL DEFAULT 'TABLE',
    "location_label" VARCHAR(80) NOT NULL DEFAULT '',
    "customer_id" VARCHAR(32),
    "customer_name" VARCHAR(120) NOT NULL DEFAULT 'Guest',
    "customer_phone" VARCHAR(30) NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "subtotal" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "tax_amount" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "service_charge_amount" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "total_amount" DECIMAL(10,2) NOT NULL,
    "estimated_prep_minutes" INTEGER NOT NULL DEFAULT 15,
    "status" VARCHAR(24) NOT NULL DEFAULT 'ORDER_PLACED',
    "payment_method" VARCHAR(20) NOT NULL DEFAULT 'CASH',
    "payment_status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    "idempotency_key" VARCHAR(120),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "order_items" (
    "id" SERIAL NOT NULL,
    "order_id" VARCHAR(32) NOT NULL,
    "dish_db_id" INTEGER,
    "dish_id" VARCHAR(32),
    "dish_name" VARCHAR(150) NOT NULL,
    "unit_price" DECIMAL(10,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "line_total" DECIMAL(10,2) NOT NULL,
    "prep_time_minutes" INTEGER NOT NULL DEFAULT 15,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "payments" (
    "id" SERIAL NOT NULL,
    "payment_id" VARCHAR(32) NOT NULL,
    "order_id" VARCHAR(32) NOT NULL,
    "restaurant_id" VARCHAR(32) NOT NULL,
    "method" VARCHAR(20) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
    "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    "razorpay_order_id" VARCHAR(120),
    "razorpay_payment_id" VARCHAR(120),
    "razorpay_signature" VARCHAR(255),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "qr_codes" (
    "id" SERIAL NOT NULL,
    "qr_id" VARCHAR(32) NOT NULL,
    "restaurant_id" VARCHAR(32) NOT NULL,
    "target_type" VARCHAR(10) NOT NULL,
    "target_id" VARCHAR(32) NOT NULL,
    "target_label" VARCHAR(80) NOT NULL,
    "target_url" TEXT NOT NULL,
    "qr_data_url" TEXT NOT NULL,
    "scan_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qr_codes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "reviews" (
    "id" SERIAL NOT NULL,
    "review_id" VARCHAR(32) NOT NULL,
    "restaurant_id" VARCHAR(32) NOT NULL,
    "order_id" VARCHAR(32),
    "dish_db_id" INTEGER,
    "customer_id" VARCHAR(32),
    "customer_name" VARCHAR(120) NOT NULL DEFAULT 'Guest',
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "assistance_requests" (
    "id" SERIAL NOT NULL,
    "request_id" VARCHAR(32) NOT NULL,
    "restaurant_id" VARCHAR(32) NOT NULL,
    "table_or_room_id" VARCHAR(32) NOT NULL,
    "request_type" VARCHAR(40) NOT NULL DEFAULT 'WAITER_ASSISTANCE',
    "message" TEXT NOT NULL DEFAULT '',
    "status" VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistance_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "restaurants_restaurant_id_key" ON "restaurants"("restaurant_id");
CREATE INDEX IF NOT EXISTS "idx_restaurants_owner" ON "restaurants"("owner_id");
CREATE UNIQUE INDEX IF NOT EXISTS "users_user_id_key" ON "users"("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_key" ON "users"("email");
CREATE INDEX IF NOT EXISTS "idx_users_restaurant_role" ON "users"("restaurant_id", "role");
CREATE UNIQUE INDEX IF NOT EXISTS "restaurant_settings_restaurant_id_key" ON "restaurant_settings"("restaurant_id");
CREATE UNIQUE INDEX IF NOT EXISTS "tables_table_id_key" ON "tables"("table_id");
CREATE INDEX IF NOT EXISTS "idx_tables_restaurant" ON "tables"("restaurant_id");
CREATE UNIQUE INDEX IF NOT EXISTS "tables_restaurant_id_table_number_key" ON "tables"("restaurant_id", "table_number");
CREATE UNIQUE INDEX IF NOT EXISTS "rooms_room_id_key" ON "rooms"("room_id");
CREATE INDEX IF NOT EXISTS "idx_rooms_restaurant" ON "rooms"("restaurant_id");
CREATE UNIQUE INDEX IF NOT EXISTS "rooms_restaurant_id_room_number_key" ON "rooms"("restaurant_id", "room_number");
CREATE UNIQUE INDEX IF NOT EXISTS "categories_category_id_key" ON "categories"("category_id");
CREATE INDEX IF NOT EXISTS "idx_categories_restaurant" ON "categories"("restaurant_id");
CREATE UNIQUE INDEX IF NOT EXISTS "categories_restaurant_id_slug_key" ON "categories"("restaurant_id", "slug");
CREATE UNIQUE INDEX IF NOT EXISTS "dishes_dish_id_key" ON "dishes"("dish_id");
CREATE INDEX IF NOT EXISTS "idx_dishes_restaurant" ON "dishes"("restaurant_id");
CREATE INDEX IF NOT EXISTS "idx_dishes_category" ON "dishes"("category_id");
CREATE UNIQUE INDEX IF NOT EXISTS "inventory_inventory_id_key" ON "inventory"("inventory_id");
CREATE UNIQUE INDEX IF NOT EXISTS "inventory_dish_db_id_key" ON "inventory"("dish_db_id");
CREATE INDEX IF NOT EXISTS "idx_inventory_restaurant" ON "inventory"("restaurant_id");
CREATE UNIQUE INDEX IF NOT EXISTS "orders_order_id_key" ON "orders"("order_id");
CREATE INDEX IF NOT EXISTS "idx_orders_restaurant_created" ON "orders"("restaurant_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "idx_orders_table" ON "orders"("restaurant_id", "table_or_room_id");
CREATE INDEX IF NOT EXISTS "idx_orders_customer" ON "orders"("customer_id", "created_at" DESC);
CREATE UNIQUE INDEX IF NOT EXISTS "orders_restaurant_id_idempotency_key_key" ON "orders"("restaurant_id", "idempotency_key");
CREATE INDEX IF NOT EXISTS "idx_order_items_order" ON "order_items"("order_id");
CREATE UNIQUE INDEX IF NOT EXISTS "payments_payment_id_key" ON "payments"("payment_id");
CREATE INDEX IF NOT EXISTS "idx_payments_restaurant" ON "payments"("restaurant_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "idx_payments_order" ON "payments"("order_id");
CREATE UNIQUE INDEX IF NOT EXISTS "qr_codes_qr_id_key" ON "qr_codes"("qr_id");
CREATE INDEX IF NOT EXISTS "idx_qr_codes_target" ON "qr_codes"("target_id");
CREATE UNIQUE INDEX IF NOT EXISTS "qr_codes_restaurant_id_target_id_key" ON "qr_codes"("restaurant_id", "target_id");
CREATE UNIQUE INDEX IF NOT EXISTS "reviews_review_id_key" ON "reviews"("review_id");
CREATE INDEX IF NOT EXISTS "idx_reviews_restaurant" ON "reviews"("restaurant_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "idx_reviews_dish" ON "reviews"("dish_db_id");
CREATE INDEX IF NOT EXISTS "idx_assistance_restaurant" ON "assistance_requests"("restaurant_id", "created_at" DESC);
CREATE UNIQUE INDEX IF NOT EXISTS "assistance_requests_request_id_key" ON "assistance_requests"("request_id");

ALTER TABLE "users" ADD CONSTRAINT "users_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("restaurant_id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "restaurant_settings" ADD CONSTRAINT "restaurant_settings_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tables" ADD CONSTRAINT "tables_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "categories" ADD CONSTRAINT "categories_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("category_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inventory" ADD CONSTRAINT "inventory_dish_db_id_fkey" FOREIGN KEY ("dish_db_id") REFERENCES "dishes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_dish_db_id_fkey" FOREIGN KEY ("dish_db_id") REFERENCES "dishes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "qr_codes" ADD CONSTRAINT "qr_codes_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("order_id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_dish_db_id_fkey" FOREIGN KEY ("dish_db_id") REFERENCES "dishes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "assistance_requests" ADD CONSTRAINT "assistance_requests_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("restaurant_id") ON DELETE CASCADE ON UPDATE CASCADE;
