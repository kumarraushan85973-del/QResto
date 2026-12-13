# SmartServe AI – Production Deployment Guide

## 1. Environment Variables

Never commit `.env` files or secrets to Git. Copy the templates:
- Root reference: [`.env.example`](file:///C:/Users/kumar/.gemini/antigravity/scratch/smartserve-ai/.env.example)
- Backend: [`backend/.env.example`](file:///C:/Users/kumar/.gemini/antigravity/scratch/smartserve-ai/backend/.env.example)
- Frontend: [`frontend/.env.example`](file:///C:/Users/kumar/.gemini/antigravity/scratch/smartserve-ai/frontend/.env.example)

### Backend Environment Variables (`backend/.env`)
| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | Yes | Port for Express + Socket.IO server (default `5000`) |
| `NODE_ENV` | Yes | `production` in deployment, `development` locally |
| `DATABASE_URL` | Prod | PostgreSQL connection string (`postgresql://user:pass@host:5432/smartserve`). If empty locally, uses embedded PGlite (`backend/data/pgdata`). |
| `DATABASE_SSL` | Optional | Set `true` for managed cloud PostgreSQL (Neon, Supabase, RDS, Render) |
| `JWT_SECRET` | Yes | Strong 64+ character random secret for signing JWT tokens |
| `JWT_EXPIRES_IN` | Optional | Token lifetime (default `7d`) |
| `FRONTEND_URL` | Yes | Deployed frontend origin for CORS & QR URLs (e.g. `https://smartserve.vercel.app`) |
| `CLOUDINARY_CLOUD_NAME` | Optional | Cloudinary cloud name for dish photo uploads (falls back to `/uploads` locally) |
| `CLOUDINARY_API_KEY` | Optional | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Optional | Cloudinary API secret |
| `RAZORPAY_KEY_ID` | Optional | Razorpay Live/Test Key ID (`rzp_live_...` or `rzp_test_...`). Falls back to interactive test mode if unset. |
| `RAZORPAY_KEY_SECRET` | Optional | Razorpay Key Secret for HMAC-SHA256 payment verification |

### Frontend Environment Variables (`frontend/.env`)
| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_URL` | Prod | Full backend URL (e.g. `https://smartserve-api.onrender.com`). Leave empty locally to use Vite dev proxy. |

---

## 2. Database Setup & Prisma Migrations

1. Provision a PostgreSQL 16+ database (e.g., Neon, Supabase, Render PostgreSQL, or Docker Postgres).
2. Set `DATABASE_URL` in `backend/.env`.
3. Generate Prisma Client & deploy migrations:
   ```bash
   cd backend
   npx prisma generate
   npx prisma migrate deploy
   ```
4. Seed initial demo data (optional for staging/demo):
   ```bash
   npm run seed
   ```

---

## 3. Build & Verification Commands

From the repository root:
```bash
npm run lint     # Runs ESLint on backend & frontend
npm run build    # Runs tsc on backend and tsc -b + vite build on frontend
npm test         # Runs Vitest + Supertest backend integration suite
```

---

## 4. Vercel Deployment (Frontend)

1. Import the repository into Vercel and set **Root Directory** to `frontend`.
2. Vercel automatically reads [`frontend/vercel.json`](file:///C:/Users/kumar/.gemini/antigravity/scratch/smartserve-ai/frontend/vercel.json) (`npm run build`, output `dist`, SPA rewrites).
3. Add environment variable `VITE_API_URL=https://<your-backend-host>`.
4. Deploy.

### Backend Hosting & Real-Time Fallback
- **Recommended for persistent Socket.IO WebSockets:** Deploy `backend/` to Render, Railway, Fly.io, or Docker Compose (`docker compose up --build`).
- **Serverless / Restricted WebSocket Fallback:** If a hosting environment or network blocks persistent WebSocket connections, the Customer Menu, Chef Dashboard, and Admin Dashboard automatically fall back to React Query HTTP polling (`4s–8s` intervals) whenever `socketConnected === false`.

---

## 5. Cloudinary & Razorpay Setup

### Cloudinary (Cloud Dish Images)
1. Create a free Cloudinary account and copy **Cloud Name**, **API Key**, and **API Secret**.
2. Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `backend/.env`.
3. When unset, uploaded dish images are stored locally under `backend/uploads/` and served via `/uploads/...`.

### Razorpay (Online UPI / Card Payments)
1. Create a Razorpay account and generate Test or Live API keys (`Key ID` + `Key Secret`).
2. Either set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` globally in `backend/.env`, OR configure per-restaurant keys securely in **Admin Dashboard → Hours & Settings** (the secret is never returned to frontend clients).
3. When credentials are unset, SmartServe AI runs an interactive Test Mode flow while still verifying HMAC signatures and `razorpayOrderId` bindings server-side.

---

## 6. GitHub Actions CI/CD

Workflow file: [`.github/workflows/ci.yml`](file:///C:/Users/kumar/.gemini/antigravity/scratch/smartserve-ai/.github/workflows/ci.yml)
Runs on every push and pull request to `main`/`master`:
- Backend `npm ci`, `prisma generate`, `tsc`, `eslint .`, `vitest run`
- Frontend `npm ci`, `eslint .`, `tsc -b && vite build`
