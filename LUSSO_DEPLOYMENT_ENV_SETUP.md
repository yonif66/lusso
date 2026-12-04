# Lusso Pastry and Coffee — Deployment Environment Setup Guide

This guide covers configuring **Local Development**, **Supabase**, **Render** (Express API), and **Netlify** (Vite SPA + `/api/*` proxy) for production deployment.

---

## 1. Locate and Configure Local Environment Files

1. Inspect `.env.example` in the project root.
2. Copy `.env.example` to `.env` (for full-stack `tsx server.ts` + Vite so `dotenv/config` and Vite both read it) or `.env.local` (Vite-only):
   ```bash
   cp .env.example .env
   ```
   Both `.env` and `.env.local` are excluded by `.gitignore`.
3. In local development (`NODE_ENV=development`), leaving `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` blank runs `LocalDevelopmentStore` (`.local-dev-store.json`). In `NODE_ENV=production`, the server **refuses** to fall back to `LocalDevelopmentStore`.

---

## 2. Generate a Secure `AUTH_JWT_SECRET`

`AUTH_JWT_SECRET` requires at least 32 characters (`server/config/env.ts`). Generate a 64-character hex string:

```bash
# Option A: OpenSSL
openssl rand -hex 32

# Option B: Node.js
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Store this only in backend environments (Render / local `.env`). Never copy it into Netlify or `VITE_*` variables.

---

## 3. Supabase Production Verification & Credentials

> **Note:** Source files in `supabase/migrations/` (`001`–`012`) define the full schema, RLS, and storage policies, **but live Supabase dashboard state cannot be verified from the repository and must be confirmed manually below.**

1. Open [Supabase Dashboard](https://supabase.com/dashboard) → select your project.
2. **Collect API Credentials (Project Settings → API):**
   - **Project URL** → `SUPABASE_URL`
   - **`anon` (`public`) key** → `SUPABASE_ANON_KEY`
   - **`service_role` (`secret`) key** → `SUPABASE_SERVICE_ROLE_KEY` *(Backend only)*
3. **Verify Migrations `001`–`012` Applied (SQL Editor):**
   Run in numeric order if not already applied:
   - `001_lusso_core_schema.sql` through `012_security_hardening_rls.sql`.
   - Confirm key tables exist (`profiles`, `roles`, `user_roles`, `categories`, `products`, `orders`, `payments`, `payment_providers`, `daily_closing_reports`, `ingredients`, `recipes`, `recipe_versions`, `promotions`, `newsletter_subscribers`, `contact_inquiries`, `system_settings`, `activity_logs`) and RPC `create_lusso_order_tx` exists.
4. **Verify Email Authentication (Authentication → Providers → Email):**
   - Confirm **Email** sign-in is enabled.
   - Check **"Confirm email"** setting: `supabaseStore.ts` returns an active `session` immediately on `signUp` only when email confirmation is disabled; if enabled, newly registered users must confirm their email before logging in.
5. **Verify Storage Bucket & Policies (Storage → Buckets):**
   - Confirm bucket `product-images` exists, is **Public**, allows JPEG/PNG/WebP (`5 MB` limit), and has the `002_rls_and_storage.sql` policies (`product_images_bucket_public_read`, `staff_insert`, `staff_update`, `staff_delete`).
6. **Verify Initial `owner_super_admin` Account:**
   After creating the owner user via Supabase Auth or `/api/auth/register`, verify or assign the role in SQL Editor:
   ```sql
   INSERT INTO public.user_roles (user_id, role_id)
   SELECT p.id, r.id
   FROM public.profiles p
   JOIN public.roles r ON r.code = 'owner_super_admin'
   WHERE p.email = 'your-owner-email@domain.com'
   ON CONFLICT DO NOTHING;
   ```

---

## 4. Configure Backend on Render

1. Open [Render Dashboard](https://dashboard.render.com) → Web Service connected to this repository.
2. **Runtime & Start Commands:**
   - **Node.js Version:** `>= 22.18.0` (configured in `package.json` `"engines": { "node": ">=22.18.0" }`, required for unflagged `node server.ts`).
   - **Build Command:** `npm install` *(note: `tsx` is in `dependencies`, so production installs keep it available)*.
   - **Start Command:** `npm start` (runs `node server.ts` on Node `>=22.18.0`) **or** `npm run start:render` (runs `tsx server.ts`, safe on any supported Node 20/22 runtime).
3. **Environment Variables (Render → Environment):**

| Key | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `FRONTEND_ORIGIN` | `https://lussopastry.netlify.app` *(exact comma-separated HTTPS origin(s), no trailing slash)* |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | `<your-supabase-anon-key>` |
| `SUPABASE_SERVICE_ROLE_KEY` | `<your-supabase-service-role-key>` |
| `SUPABASE_PRODUCT_BUCKET` | `product-images` |
| `AUTH_JWT_SECRET` | `<64-char hex secret from Step 2>` |
| `TRUST_PROXY` | `true` |
| `ENFORCE_HTTPS` | `true` |

4. Leave `PORT` unset (Render injects `PORT` dynamically).
5. Deploy Render and copy your live Render hostname (e.g., `lusso-pastry-api.onrender.com`).

---

## 5. Configure Netlify Proxy, SPA Routing, and Frontend Variables

`netlify.toml` in the repository root already configures:
- Build command `npm run build` and publish directory `dist`.
- `/api/*` → Render proxy rewrite (`status = 200`, `force = true`) so `lusso_session` cookies remain **first-party** on the Netlify origin and `Authorization`, `Cookie`, and `Origin` headers forward cleanly without redirect loops.
- `/*` → `/index.html` SPA fallback (`status = 200`, `force = false`) so static assets in `dist/` load normally and client routes (`/`, `/menu`, `/admin`, `/product/:slug`) work on direct refresh.

**Required steps before deploying Netlify:**

1. Open `netlify.toml` and replace `YOUR_RENDER_SERVICE.onrender.com` with your live Render hostname:
   ```toml
   [[redirects]]
     from = "/api/*"
     to = "https://<your-actual-render-service>.onrender.com/api/:splat"
     status = 200
     force = true
   ```
2. In **Netlify → Site configuration → Environment variables**, set:

| Key | Value |
| --- | --- |
| `VITE_API_BASE_URL` | `/api` *(works with the `netlify.toml` `/api/*` proxy)* |
| `VITE_GA_MEASUREMENT_ID` | *(Optional)* `G-XXXXXXXXXX` |

   *(Do NOT add `SUPABASE_SERVICE_ROLE_KEY`, `AUTH_JWT_SECRET`, or `DATABASE_URL` to Netlify.)*
3. Trigger **Clear cache and deploy site** on Netlify.

---

## 6. Custom Domain Updates (If Moving Off `lussopastry.netlify.app`)

Currently, `public/robots.txt`, `public/sitemap.xml`, and `src/components/seo/RouteMetadata.tsx` consistently use `https://lussopastry.netlify.app`. If you bind a custom domain later:

1. Update `Sitemap:` host in `public/robots.txt`.
2. Update `<loc>` URLs in `public/sitemap.xml`.
3. Update the SSR-less fallback origin in `src/components/seo/RouteMetadata.tsx`.
4. Add the custom origin to `FRONTEND_ORIGIN` on Render (e.g., `https://lussopastry.netlify.app,https://lussopastry.com,https://www.lussopastry.com`).

---

## 7. Verify Production Safety, Supabase Mode, and Auth Persistence

1. **Check Render Health Endpoint:**
   ```bash
   curl -s https://<your-render-service>.onrender.com/api/health
   ```
   Confirm `"dataStoreMode": "supabase"` (never `"local_development_store"`).
2. **Verify Netlify `/api/*` Proxy & Catalog:**
   ```bash
   curl -s https://lussopastry.netlify.app/api/health
   curl -s https://lussopastry.netlify.app/api/products | head -c 300
   ```
   Both should return JSON (`"success": true`), not HTML from `index.html`.
3. **Verify SPA Refresh Routing:**
   Open `https://lussopastry.netlify.app/menu` and `https://lussopastry.netlify.app/admin` directly in a browser and press refresh; both should render the React app (`HTTP 200`).
4. **Verify Login + Page Refresh Session Persistence:**
   Sign in via `/account` or `/admin`, inspect DevTools → Application → Cookies for `lusso_session` (`HttpOnly`, `Secure`, `SameSite=None`) scoped to your Netlify domain, then hard-refresh the page and confirm `GET /api/auth/session` returns `"authenticated": true`.
5. **Verify Storage Upload:**
   Upload a product image in `/admin` and verify the resulting image URL loads from `https://<project-ref>.supabase.co/storage/v1/object/public/product-images/...`.

---

## 8. Troubleshooting

| Symptom / Error | Cause | Fix |
| --- | --- | --- |
| Render crashes at boot: `SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured` | Missing Supabase keys in production | Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on Render |
| Render crashes at boot: `FRONTEND_ORIGIN must be explicitly set...` | `FRONTEND_ORIGIN` is missing or `*` in production | Set `FRONTEND_ORIGIN=https://lussopastry.netlify.app` on Render |
| `/api/*` on Netlify returns DNS error or fails | `YOUR_RENDER_SERVICE.onrender.com` was not replaced in `netlify.toml` | Update `netlify.toml` with live Render URL and redeploy Netlify |
| `403 ORIGIN_FORBIDDEN` on login/mutations | `FRONTEND_ORIGIN` on Render doesn't match browser origin | Ensure `FRONTEND_ORIGIN` matches the exact `https://...` Netlify origin (no trailing `/`) |
| Render fails on `node server.ts` | Render running Node `< 22.18.0` | Ensure Node `>= 22.18.0` or set Start Command to `npm run start:render` |
| `500 STORAGE_UPLOAD_FAILED` on image upload | `product-images` bucket missing or misnamed | Confirm bucket `product-images` exists in Supabase Storage and `SUPABASE_PRODUCT_BUCKET=product-images` |
