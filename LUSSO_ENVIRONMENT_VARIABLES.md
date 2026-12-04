# Lusso Pastry and Coffee — Environment Variables Reference

## A. Project Information

- **Project Name:** Lusso Pastry (`Lusso Pastry and Coffee`)
- **Technology Stack:**
  - **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4
  - **Backend:** Node.js (`>=22.18.0` for native `node server.ts`, or `tsx server.ts` via `start:render`), Express 4, TypeScript (`server.ts` + `server/`)
  - **Database / Auth / Storage SDK:** `@supabase/supabase-js` v2 (HTTP/REST + RPC)
- **Current Database & Storage:**
  - **Supabase (PostgreSQL + Supabase Auth + Supabase Storage `product-images` bucket)** — **strictly required when `NODE_ENV=production`** (`assertProductionConfig()` in `server/config/env.ts` and `getStore()` in `server/db/index.ts` refuse to start or fall back to `LocalDevelopmentStore` in production).
  - **Local Development / Test Fallback (`LocalDevelopmentStore`):** Used automatically only when `NODE_ENV !== 'production'` and Supabase credentials are unset, persisting to `.local-dev-store.json`.
- **Planned Hosting Architecture:**
  - **Frontend:** Netlify (static Vite build from `dist/`, configured via `netlify.toml`)
  - **Backend API:** Render (Node.js Express web service)
  - **Database, Auth & Image Storage:** Supabase

---

## B. Environment Variable Inventory

Every variable below was verified by inspecting the source files in `server.ts`, `vite.config.ts`, `server/`, and `src/`.

| Variable | Purpose | Required/Optional | Exposure | Used By | Hosting Location | Default |
| --- | --- | --- | --- | --- | --- | --- |
| `NODE_ENV` | Controls dev Vite middleware vs. prod static/CSP mode, `trustProxy`, `enforceHttps`, fail-fast prod checks, and test behavior (`server/config/env.ts`, `server/db/index.ts`, `server/middleware/rateLimit.ts`, `server/utils/monitoring.ts`) | Required in prod (auto-set by Render) | Server-side config | Backend | Render (`production`) / Local | `development` |
| `PORT` | HTTP port Express listens on (`server/config/env.ts`, `server.ts`) | Optional locally; managed by Render | Server-side config | Backend | Render (auto-injected) / Local | `3000` (via `DEFAULT_APP_PORT`) |
| `DEFAULT_APP_PORT` | Fallback port when `PORT` is unset in non-production or collides with `NGINX_PORT` (`server/config/env.ts`) | Optional | Server-side config | Backend | Local / Optional Render | `3000` |
| `NGINX_PORT` | Reverse-proxy port number to avoid binding collision if inherited `PORT` matches (`server/config/env.ts`) | Optional | Server-side config | Backend | Local / Reverse-proxy hosts (not needed on Render) | `null` (unset) |
| `DISABLE_HMR` | Disables Vite HMR and file watcher in non-production (`server.ts`, `vite.config.ts`) | Optional (dev only) | Server-side / build-tool config | Local dev server | Local / AI Studio only | `false` (unset) |
| `FRONTEND_ORIGIN` | Allowed origin(s) (comma-separated) for Express `cors` and cookie CSRF origin checks (`server.ts`, `server/config/env.ts`, `server/middleware/security.ts`). Production startup aborts if unset or `*`. | **Required in production** | Server-side config | Backend | Render / Local | `*` (dev only; rejected in prod) |
| `AUTH_JWT_SECRET` | HMAC-SHA256 secret (`>= 32` chars) used to sign/verify JWTs in `LocalDevelopmentStore` (`server/config/env.ts`, `server/db/localStore.ts`) | Optional (not used by `SupabaseDataStore`; keeps server startup warning clean) | **Private secret** | Backend | Render / Local | Auto-generated random 64-hex string saved to `.lusso-jwt-secret` |
| `TRUST_PROXY` | Enables `app.set('trust proxy', 1)` for `X-Forwarded-*` headers (`server.ts`, `server/config/env.ts`) | Optional | Server-side config | Backend | Render (`true` by default when `NODE_ENV=production`) / Local | `true` in prod, `false` in dev |
| `ENFORCE_HTTPS` | Redirects non-HTTPS requests (`x-forwarded-proto !== https`) to HTTPS in production (`server.ts`, `server/config/env.ts`, `server/middleware/security.ts`) | Optional | Server-side config | Backend | Render (`true` by default when `NODE_ENV=production`) / Local | `true` in prod, `false` in dev |
| `SUPABASE_URL` | Supabase Project HTTPS URL for server admin/auth clients and CSP `connect-src` (`server/config/env.ts`, `server/config/supabase.ts`, `server/middleware/security.ts`) | **Required in production** | Server-side config (public URL) | Backend | Render / Local | `''` (falls back to `VITE_SUPABASE_URL`) |
| `SUPABASE_ANON_KEY` | Supabase public `anon` key used by `getSupabasePublicAuth()` for `signUp`, `signInWithPassword`, and `resetPasswordForEmail` (`server/config/env.ts`, `server/config/supabase.ts`, `server/db/supabaseStore.ts`) | Recommended in production (falls back to admin client if omitted) | Server-side config (public key) | Backend | Render / Local | `''` (falls back to `VITE_SUPABASE_ANON_KEY`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase privileged `service_role` key used by `getSupabaseAdmin()` for DB reads/writes, token verification, and Storage uploads (`server/config/env.ts`, `server/config/supabase.ts`, `server/services/productService.ts`) | **Required in production** | **Private secret** | Backend | Render / Local | `''` |
| `SUPABASE_PRODUCT_BUCKET` | Supabase Storage bucket name for uploaded product and category images (`server/config/env.ts`, `server/services/productService.ts`) | Optional | Server-side config | Backend | Render / Local | `product-images` |
| `DATABASE_URL` | PostgreSQL connection string for `getPgPool()` in `server/config/supabase.ts` | Optional (**unused at runtime**) | **Private secret** | Backend helper (unused) / Manual SQL CLI | Not required on Render or Netlify | `''` |
| `VITE_API_BASE_URL` | Base URL prepended to all `API_ENDPOINTS` fetches in `patisserieRepository.ts`, `adminRepository.ts`, and `AuthContext.tsx` (`src/config/api.ts`) | Optional with `netlify.toml` `/api/*` proxy (`/api`); **Required** if calling Render directly | Public browser variable | Frontend | Netlify (build-time) / Local | `/api` |
| `VITE_GA_MEASUREMENT_ID` | Google Analytics 4 measurement ID (`G-...`), loaded client-side only after cookie consent; also added to Express CSP if set (`src/lib/analytics.ts`, `server/config/env.ts`, `server/middleware/security.ts`) | Optional | Public browser variable | Frontend (and optional Backend CSP) | Netlify (build-time) / Optional Render | `''` |
| `VITE_SUPABASE_URL` | Public Supabase URL read by unused `getBrowserSupabaseClient()` in `src/lib/supabaseClient.ts` and as server fallback (`src/config/api.ts`, `server/config/env.ts`) | Optional (**unused in active React UI**) | Public browser variable | Frontend helper (unused) / Backend fallback | Optional (not needed for current REST architecture) | `''` |
| `VITE_SUPABASE_ANON_KEY` | Public Supabase anon key read by unused `getBrowserSupabaseClient()` in `src/lib/supabaseClient.ts` and as server fallback (`src/config/api.ts`, `server/config/env.ts`) | Optional (**unused in active React UI**) | Public browser variable | Frontend helper (unused) / Backend fallback | Optional (not needed for current REST architecture) | `''` |

### Variables Explicitly Confirmed as Unused (Not Required)

- **`GEMINI_API_KEY`**: Referenced in the root `README.md` template and `@google/genai` is listed in `package.json`, **but no file in `src/` or `server/` imports `@google/genai` or reads `GEMINI_API_KEY`**.
- **`CLOUDINARY_*`**: Not integrated anywhere in the codebase. Product and category image uploads use Supabase Storage (`SUPABASE_PRODUCT_BUCKET`).

---

## C. Security Classification

### 1. Public Browser Variables (`VITE_*`)
- `VITE_API_BASE_URL`
- `VITE_GA_MEASUREMENT_ID`
- `VITE_SUPABASE_URL` *(unused by active UI)*
- `VITE_SUPABASE_ANON_KEY` *(unused by active UI)*

Vite statically embeds `import.meta.env.VITE_*` values into the compiled client bundle (`dist/`) during `npm run build`. Anyone inspecting browser JavaScript can read them. **Never** place `SUPABASE_SERVICE_ROLE_KEY`, `AUTH_JWT_SECRET`, `DATABASE_URL`, or private API keys in any `VITE_*` variable.

### 2. Server-Side Configuration (Non-Secret Operational Settings)
- `NODE_ENV`, `PORT`, `DEFAULT_APP_PORT`, `NGINX_PORT`, `DISABLE_HMR`
- `FRONTEND_ORIGIN`, `TRUST_PROXY`, `ENFORCE_HTTPS`
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_PRODUCT_BUCKET`

### 3. Private Secrets (Backend Only — Never Expose to Browser or Git)
- **`SUPABASE_SERVICE_ROLE_KEY`**: Bypasses Supabase Row Level Security (RLS), verifies user sessions (`admin.auth.getUser`), and manages Storage objects.
- **`AUTH_JWT_SECRET`**: Signs/verifies HS256 JWT tokens in `LocalDevelopmentStore`.
- **`DATABASE_URL`**: Contains PostgreSQL database credentials (`unused at runtime`, optional for manual SQL tooling only).

---

## D. Hosting Configuration

### 1. Local Development (Integrated Express + Vite Server)
`npm run dev` runs `tsx server.ts` on `http://0.0.0.0:3000`.

- **Local fallback mode (`NODE_ENV=development`, no Supabase keys):** Uses `LocalDevelopmentStore` (`.local-dev-store.json`).
- **Local Supabase testing mode (`.env` in project root for `dotenv/config` + `VITE_*`):**
  - `NODE_ENV=development`
  - `PORT=3000`
  - `FRONTEND_ORIGIN=*`
  - `SUPABASE_URL=https://<project-ref>.supabase.co`
  - `SUPABASE_ANON_KEY=<your-anon-key>`
  - `SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>`
  - `SUPABASE_PRODUCT_BUCKET=product-images`
  - `VITE_API_BASE_URL=/api`

### 2. Netlify Frontend (Build-Time Variables + `netlify.toml`)
Netlify builds `npm run build` → `dist/` using `netlify.toml`.

- **Using the `netlify.toml` `/api/*` proxy (recommended for first-party `lusso_session` cookies):**
  - Replace `YOUR_RENDER_SERVICE.onrender.com` in `netlify.toml` with your live Render hostname.
  - Set **`VITE_API_BASE_URL`** = `/api` (or leave unset to use the `/api` default).
  - Set **`VITE_GA_MEASUREMENT_ID`** *(optional)* = `G-XXXXXXXXXX`.
- **If bypassing the Netlify proxy (direct Netlify → Render calls):**
  - Remove or adjust the `/api/*` redirect in `netlify.toml` and set **`VITE_API_BASE_URL`** = `https://<your-render-service>.onrender.com/api` (note: cross-site cookies may be blocked by strict browsers unless sharing a root domain).

### 3. Render Backend (Runtime Variables)
Render runs Express (`npm start` on Node `>=22.18.0`, or `npm run start:render` / `tsx server.ts`).

Configure in **Render → Web Service → Environment**:
- **`NODE_ENV`**: `production`
- **`FRONTEND_ORIGIN`**: `https://lussopastry.netlify.app` *(exact comma-separated HTTPS origin(s), no trailing slash)*
- **`SUPABASE_URL`**: `https://<project-ref>.supabase.co`
- **`SUPABASE_ANON_KEY`**: `<your-supabase-anon-key>`
- **`SUPABASE_SERVICE_ROLE_KEY`**: `<your-supabase-service-role-key>`
- **`SUPABASE_PRODUCT_BUCKET`**: `product-images`
- **`AUTH_JWT_SECRET`**: `<64-char random hex secret>` *(recommended so server emits no missing-secret warning)*
- **`TRUST_PROXY`**: `true` *(auto-enabled when `NODE_ENV=production`)*
- **`ENFORCE_HTTPS`**: `true` *(auto-enabled when `NODE_ENV=production`)*
- **`PORT`**: Managed automatically by Render.

### 4. Supabase Database and Storage
- Obtain `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` from **Supabase Dashboard → Project Settings → API**.
- Apply migrations `001` through `012` in `supabase/migrations/`.
- Enable Email + Password provider under **Authentication → Providers**.
- Verify `product-images` Storage bucket and policies from `002_rls_and_storage.sql`.

---

## E. Deployment Notes

1. **Production Fail-Fast Safety (`assertProductionConfig` & `getStore`):**
   - When `NODE_ENV=production`, `server.ts` and `server/db/index.ts` refuse to start or serve requests unless both `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set, preventing silent fallback to `LocalDevelopmentStore`.
   - `assertProductionConfig()` also rejects startup if `FRONTEND_ORIGIN` is unset or `*` in production.
2. **Netlify Proxy & Session Persistence (`netlify.toml`):**
   - `AuthContext.tsx` keeps `accessToken` in memory only and depends on the `HttpOnly` `lusso_session` cookie (`SameSite=None; Secure`) for session persistence across page reloads (`GET /api/auth/session`).
   - `netlify.toml` proxies `/api/*` → `https://YOUR_RENDER_SERVICE.onrender.com/api/:splat` (`status = 200`, `force = true`) BEFORE the SPA fallback (`/*` → `/index.html`, `status = 200`, `force = false`). This keeps `lusso_session` first-party on the Netlify origin while preserving `Authorization`, `Cookie`, and `Origin` headers without weakening CORS or CSRF origin checks.
3. **Node.js Runtime Compatibility on Render:**
   - `package.json` specifies `"engines": { "node": ">=22.18.0" }` (minimum version for unflagged `node server.ts` TypeScript type-stripping, verified locally on `v22.23.5`).
   - `tsx` is in `dependencies` (not `devDependencies`), and `"start:render": "tsx server.ts"` is available if Render runs an older Node version or `NODE_ENV=production` during install.
4. **Domain Consistency & Custom Domain Updates:**
   - `public/robots.txt`, `public/sitemap.xml`, and the SSR-less fallback in `src/components/seo/RouteMetadata.tsx` consistently reference `https://lussopastry.netlify.app`.
   - When switching to a custom domain (e.g., `https://lussopastry.com`), update those three files plus `FRONTEND_ORIGIN` on Render.

---

## F. Source-Code vs. External Supabase Verification Checklist

### Verified in Repository Source Code
- [x] Migrations `001` through `012` exist in `supabase/migrations/`.
- [x] `002_rls_and_storage.sql` defines `product-images` bucket (`public = TRUE`, 5 MB limit, JPEG/PNG/WebP) and storage policies (`product_images_bucket_public_read`, `staff_insert`, `staff_update`, `staff_delete`).
- [x] `012_security_hardening_rls.sql` hardens RLS on `profiles`, `orders`, `payment_verifications`, `daily_closing_reports`, `newsletter_subscribers`, and creates `contact_inquiries`.
- [x] `assertProductionConfig()` and `getStore()` block `LocalDevelopmentStore` and wildcard `FRONTEND_ORIGIN=*` in production.

### Requires Manual Verification in External Dashboards
- [ ] **Migrations Applied (`001`–`012`):** Confirm all 12 SQL files executed cleanly against the production Supabase project.
- [ ] **Email Authentication:** Confirm **Email** provider is enabled under **Authentication → Providers** and check email-confirmation settings against registration UX.
- [ ] **Storage Bucket & Policies:** Confirm `product-images` exists in **Storage → Buckets** with public read and staff write policies active.
- [ ] **Initial `owner_super_admin` User:** Confirm an owner account exists in `auth.users`, `public.profiles`, and `public.user_roles`.
- [ ] **Live Netlify Proxy Placeholder:** Replace `YOUR_RENDER_SERVICE.onrender.com` in `netlify.toml` with the actual Render hostname before deploying Netlify, then verify `Set-Cookie` and `GET /api/auth/session` across reload.
