# SmartServe AI – Master Development Plan

> **Project Path:** `C:\Users\kumar\.gemini\antigravity\scratch\smartserve-ai`  
> **Created:** 2026-12-12  
> **Scope:** Full-stack inspection, security hardening, Prisma ORM integration, feature completion, automated testing, and production deployment preparation while preserving all working functionality.

---

## 1. Existing Project Inspection Summary (Phase 1)

### 1.1 Architecture & Tech Stack
- **Monorepo Structure:**
  - `backend/`: Express 4 + TypeScript (`NodeNext`), Socket.IO 4.8, Zod, JWT (`jsonwebtoken`), `bcryptjs`, `qrcode`, `multer`, `cloudinary`, `razorpay`, `helmet`, `morgan`, `pg`, `@electric-sql/pglite`, `vitest`, `supertest`.
  - `frontend/`: React 19 + TypeScript + Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), React Query v5 (`@tanstack/react-query`), React Router v7, Axios, Socket.IO Client 4.8, Lucide React.
  - Root: `package.json` scripts, `docker-compose.yml` (Postgres 16 + backend + nginx frontend), `README.md`.
- **Git Status:** No `.git` repository initialized inside `smartserve-ai`.
- **Baseline Checks (Verified):**
  - `backend` TypeScript build (`tsc`): **PASS**
  - `backend` Integration tests (`vitest run`, 8 tests): **PASS**
  - `frontend` TypeScript + Vite build (`tsc -b && vite build`): **PASS**

### 1.2 Architectural Preservation Decision
The project is already implemented as an **Express + TypeScript backend** and **React 19 + Vite + Tailwind v4 frontend** with working routing, Socket.IO server/client, QR generation, and Docker/Nginx setup. Rather than destructively rewriting the app into Next.js (which would discard working backend Socket.IO, Express routes, and Vite pages), we will **preserve and enhance the existing Express + React/Vite architecture** while adding all missing preferred technologies (`Prisma ORM`, `Recharts`, `React Hook Form` + `@hookform/resolvers`, rate limiting, ESLint, Vercel/GitHub deployment configs).

### 1.3 Completed Features Found
- **Customer Menu (`/menu/:restaurantId/:tableId`)**: QR restaurant & table/room auto-detection, live category & veg/stock filters, search, cart drawer with quantity controls & tax calculation, Razorpay demo modal + Cash checkout, idempotency key deduplication, live order tracker & table order history, staff assistance requests, Socket.IO real-time updates.
- **Chef Dashboard (`/chef`)**: Chef/Admin login gate, incoming/active/completed orders tabs, order status transitions (`ORDER_PLACED` → `ACCEPTED` → `PREPARING` → `READY_TO_SERVE` → `SERVED` / `CANCELLED`), dish CRUD modal, image upload (Cloudinary or local `/uploads`), quick availability toggles, assistance alert ack/resolve, Socket.IO kitchen room updates.
- **Admin Dashboard (`/admin`)**: Multi-restaurant switcher, basic KPI cards & CSS bar chart, top dishes, QR code gallery & generator + PNG download, table & room creation, category creation/deletion, chef account creation, user active toggle, operating hours & payment/tax settings.

### 1.4 Gaps, Bugs & Security Vulnerabilities Identified
1. **No Prisma ORM & Missing Database Models:** Currently uses raw SQL (`backend/sql/schema.sql`) without Prisma schema/migrations/client. Missing dedicated `Inventory` (and stock audit/threshold tracking) and `Reviews` models.
2. **Dish Permanent ID vs Editable Dish Code:** Currently `dish_id` (`FOOD101`) is used both as the API/UI code and the foreign key in `order_items` and is locked from editing in Chef UI. Requirements state every dish must have a permanent database ID (`id`/UUID) and a **unique editable dish code** (`dishCode`).
3. **CRITICAL Security – Privilege Escalation on Registration (`backend/src/routes/auth.ts`):** `POST /api/auth/register` allows an unauthenticated caller to register with `role: 'ADMIN'` and an existing `restaurantId` (e.g., `REST001`), gaining admin access to another owner's restaurant via `assertRestaurantPermission`.
4. **CRITICAL Security – Missing Multi-Tenant Isolation (`auth.ts`, `analytics.ts`, `socket.ts`):**
   - `GET /api/auth/users` without `?restaurantId` returns all users across all restaurants; even with `?restaurantId`, it skips `assertRestaurantPermission`.
   - `POST /api/auth/chefs` and `PATCH /api/auth/users/:userId/status` do not verify the Admin owns the target restaurant/user.
   - `GET /api/analytics/*` without `?restaurantId` aggregates data across all restaurants.
   - `join:kitchen` Socket.IO handler allows any `ADMIN` to join any restaurant's kitchen channel without ownership check.
5. **CRITICAL Bug – Payment Verification (`backend/src/routes/orders.ts`):** `POST /api/orders/:orderId/verify-payment` trusts `razorpayOrderId` from the request body without verifying it matches the stored `payments.razorpay_order_id` for that order.
6. **Order Logic Gaps:**
   - `service_charge_rate` from `restaurant_settings` is ignored in server-side order calculation and frontend checkout summary.
   - Rejecting/cancelling an order does not restore deducted dish stock.
   - Invalid status transitions (e.g., modifying already `SERVED` or `CANCELLED` orders) are not guarded.
   - Customer account-scoped order history (`/api/orders/my`) is missing.
7. **Missing Security Controls:** No rate limiting (`express-rate-limit`) on auth/orders/assistance; no explicit input sanitization; public order endpoints expose `customerPhone`.
8. **Missing Dashboard Features & Libraries:**
   - **Admin Dashboard:** Uses hand-coded CSS bars instead of **Recharts**; missing **Payment Management** tab/actions (mark cash paid, record refund, inspect payments); missing **Table/Room edit & delete UI**; missing **User Role Management** & customer management filtering; missing **Reviews** view; missing real-time Socket.IO subscription for Admin order monitoring.
   - **Chef Dashboard:** Missing **editable dish code** field, inline quick stock/price controls, dish search/filter, and **React Hook Form + Zod** form handling.
   - **Customer Dashboard:** Missing **Dish/Order Reviews & Ratings**, customer account order history view, service charge display, and automatic **polling fallback** when WebSockets are unavailable.
9. **Testing, Linting & Deployment Gaps:** No ESLint configuration or `lint` script; limited test coverage (missing tenant-isolation, payment spoofing, stock restoration, editable dish code, review, and rate-limit tests); missing root `.env.example`, `vercel.json`, `.github/workflows/ci.yml`, and `DEPLOYMENT.md`.

---

## 2. Phased Implementation Plan

### Phase 1: Project Inspection & Architecture *(Completed)*
- Inspect entire codebase, dependencies, routes, DB schema, frontend pages, and baseline builds/tests.
- Produce `DEVELOPMENT_PLAN.md`.

### Phase 2: Database Design & Prisma Integration *(Completed)*
- Added `prisma`, `@prisma/client`, `@prisma/adapter-pg`, `pglite-prisma-adapter`, `backend/prisma/schema.prisma`, and initial migration `backend/prisma/migrations/0001_init/migration.sql`.
- Added `Inventory` and `Review` models, `service_charge_amount` on `orders`, and separated permanent `dishes.id` from unique editable `dishes.dish_id` (`dishCode`) with immutable snapshots on `order_items`.

### Phase 3: Authentication, Security & Role-Based Permissions *(Completed)*
- Fixed public `ADMIN` registration hijack vulnerability and enforced strict restaurant ownership checks in `auth.ts`, `analytics.ts`, and Socket.IO `join:kitchen`.
- Added `express-rate-limit` (`authRateLimiter`, `orderRateLimiter`, `assistanceRateLimiter`, `apiRateLimiter`), `sanitizeText()` XSS sanitization, and Admin User Role Management (`PATCH /api/auth/users/:userId/role`).

### Phase 4: Restaurant, Table, Room & Settings Management *(Completed)*
- Added full restaurant profile editing, `PUT` endpoints for tables/rooms, and `serviceChargeRate` / `autoAcceptOrders` settings.

### Phase 5: Customer Menu, Cart, Reviews & Order History *(Completed)*
- Added service charge breakdown, dish ratings & reviews drawer (`POST /api/reviews`), authenticated `GET /api/orders/my`, and masked phone numbers on public endpoints.

### Phase 6: Chef Dashboard & Food Management *(Completed)*
- Added editable unique dish codes, permanent DB ID display, inline stock controls (`-1`/`+1`/`+10`), menu search, and `React Hook Form` + `Zod` validation.

### Phase 7: Order Management & Transactions *(Completed)*
- Enforced valid order status transitions and transactional stock restoration on order cancellation/rejection.

### Phase 8: QR Code Generation & Scanning *(Completed)*
- Added bulk QR generation (`POST /api/qr/generate-all`), QR deletion, and a QR path/camera scanner on the Landing page.

### Phase 9: Real-Time Synchronization & Serverless Fallback *(Completed)*
- Added automatic HTTP polling fallback (`refetchInterval`) on Customer, Chef, and Admin views when Socket.IO is disconnected.

### Phase 10: Admin Dashboard & Analytics *(Completed)*
- Added Recharts bar & pie charts, dedicated Payments Management tab (`GET/PUT /api/payments`), User Role Management, Reviews feed, and Table/Room delete controls.

### Phase 11: Online Payment Integration (Razorpay) *(Completed)*
- Enforced strict `razorpayOrderId` matching in `verify-payment` and added dynamic live Razorpay Checkout SDK loading alongside interactive Test Mode.

### Phase 12: Security, Linting & Automated Testing *(Completed)*
- Added ESLint configs for backend and frontend and expanded Vitest + Supertest integration tests to 10 passing suites.

### Phase 13: Production Deployment Preparation *(Completed)*
- Added `.gitignore`, root/frontend `.env.example`, `frontend/vercel.json`, `.github/workflows/ci.yml`, and `DEPLOYMENT.md`.
