# Lusso Pastry — Supabase Setup Instructions

## 1. Create Supabase Project
1. Create a new project in Supabase (region closest to East Africa / Europe-West as appropriate).
2. Enable **Email + Password** authentication under **Authentication → Providers**.
3. Note your project credentials:
   - `SUPABASE_URL` (Project URL)
   - `SUPABASE_ANON_KEY` (Public anon key — safe for browser)
   - `SUPABASE_SERVICE_ROLE_KEY` (Private service-role key — **backend only**, never expose in frontend)
   - `DATABASE_URL` (PostgreSQL connection string, optional if running migrations or direct `pg` queries)

## 2. Apply SQL Migrations
Run the SQL files in `supabase/migrations/` in numeric order using the Supabase SQL Editor or `supabase db push`:
1. `001_lusso_core_schema.sql` — Tables, UUID primary keys, foreign keys, indexes, constraints, `updated_at` triggers.
2. `002_rls_and_storage.sql` — Row Level Security policies, auth user provisioning trigger, `product-images` storage bucket & storage policies.
3. `003_seed_lusso_catalogue.sql` — Initial 6 system roles, public business settings, and Lusso Pastry initial categories/products/variants.
4. `004_create_order_transaction_fn.sql` — Atomic PostgreSQL order creation RPC (`create_lusso_order_tx`).
5. `005_extend_products_and_seed_collections.sql` — Extended product catalogue fields (`serving_suggestion`, gallery support) and collection seeding.
6. `006_admin_dashboard_support.sql` — Admin dashboard supporting tables: `ingredients`, `inventory_transactions`, `product_recipes`, `promotions`, `promotion_usage`, `staff_notifications`, `activity_logs`, `customer_addresses`.
7. `007_official_menu_and_contacts.sql` — Official 26-item Lusso Pastry menu catalogue, authoritative ETB prices, and boutique phone numbers (`0911153845 · 0920654828`).
8. `008_build4_operational_modules.sql` — Build 4 operational extensions: `ingredient_categories`, `suppliers`, expanded `inventory_transactions` types + idempotency + stock trail, versioned recipes (`recipes`, `recipe_versions`, `recipe_version_ingredients`), customer status & contact preferences, scoped/capped promotions + immutable `orders.promotion_snapshot`, immutable `activity_logs` diffs + `REVOKE UPDATE, DELETE`, Build 4 `system_settings` defaults, and updated `create_lusso_order_tx` RPC.
9. `009_newsletter_and_opening_hours.sql` — `newsletter_subscribers` table with explicit opt-in consent, unique normalized email index, and RLS policies; plus structured `opening_hours` default (`isConfirmed = false`) in `system_settings`.

### Verification After Running Migrations
```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;
```
Confirm `ingredient_categories`, `suppliers`, `recipes`, `recipe_versions`, `recipe_version_ingredients`, `promotions`, `activity_logs`, `system_settings`, and `newsletter_subscribers` exist, and confirm `create_lusso_order_tx` executes cleanly.

## 3. Assign Initial Owner / Staff Roles
After signing up a staff user via Supabase Auth or `/api/auth/register`, elevate their role in SQL (never from client code):
```sql
INSERT INTO public.user_roles (user_id, role_id)
SELECT p.id, r.id
FROM public.profiles p
JOIN public.roles r ON r.code = 'owner_super_admin'
WHERE p.email = 'owner@lussopastry.example'
ON CONFLICT DO NOTHING;
```

