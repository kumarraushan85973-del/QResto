# SmartServe AI – QR-Based Restaurant & Hostel Food Ordering System

Full-stack multi-restaurant SaaS platform for hotels, restaurants, hostels, and cafeterias.

## Architecture

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Query, React Hook Form + Zod, Recharts, Socket.IO Client, Lucide React (`frontend/`)
- **Backend**: Node.js, Express, TypeScript, Prisma ORM (`prisma/schema.prisma`), Socket.IO, Zod, JWT + bcryptjs, `express-rate-limit`, QRCode, Multer/Cloudinary, Razorpay (`backend/`)
- **Database**: PostgreSQL (`backend/prisma/schema.prisma` & `backend/sql/schema.sql`) — connects to any `DATABASE_URL` (`postgresql://...`) via `pg` + `@prisma/adapter-pg`, and automatically uses embedded persistent PostgreSQL (`@electric-sql/pglite` + `pglite-prisma-adapter`) locally when `DATABASE_URL` is unset.

## Quick Start (Local)

1. Install dependencies:
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```
2. Generate Prisma Client:
   ```bash
   npm --prefix backend run prisma:generate
   ```
3. Start backend API (auto-creates schema & seeds demo data on first boot):
   ```bash
   npm run dev:backend
   ```
4. Start frontend dev server:
   ```bash
   npm run dev:frontend
   ```
5. Open `http://localhost:5173` (or jump straight to `http://localhost:5173/menu/REST001/TABLE05`).

## Verification Commands

```bash
npm run lint
npm run build
npm test
```

## Demo Credentials

- **Admin / Owner**: `admin@smartserve.ai` / `admin123`
- **Chef (REST001)**: `chef@smartserve.ai` / `chef123`
- **Chef (REST002)**: `chef2@smartserve.ai` / `chef123`
- **Customer**: `customer@smartserve.ai` / `customer123`

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for PostgreSQL, Prisma migrations, Vercel, Cloudinary, Razorpay, Docker Compose, and GitHub Actions CI instructions.
