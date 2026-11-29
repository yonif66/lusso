-- =============================================================================
-- LUSSO PASTRY - ROW LEVEL SECURITY, AUTH TRIGGERS & STORAGE POLICIES
-- Migration 002
-- =============================================================================

-- Helper function to check whether the authenticated Supabase user holds any given role
CREATE OR REPLACE FUNCTION public.has_any_role(role_codes TEXT[])
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
      AND r.code = ANY(role_codes)
  );
$$;

-- Automatically provision profile + default 'customer' role when a Supabase Auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  default_role_id UUID;
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    NEW.raw_user_meta_data ->> 'phone'
  )
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO default_role_id FROM public.roles WHERE code = 'customer' LIMIT 1;
  IF default_role_id IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role_id)
    VALUES (NEW.id, default_role_id)
    ON CONFLICT (user_id, role_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Enable RLS across all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotion_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY profiles_self_or_admin_select ON public.profiles
  FOR SELECT USING (
    auth.uid() = id OR public.has_any_role(ARRAY['owner_super_admin', 'manager'])
  );
CREATE POLICY profiles_self_update ON public.profiles
  FOR UPDATE USING (auth.uid() = id);

-- Roles & User Roles (read own roles or admin manage)
CREATE POLICY roles_authenticated_read ON public.roles
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY user_roles_self_or_admin_read ON public.user_roles
  FOR SELECT USING (
    auth.uid() = user_id OR public.has_any_role(ARRAY['owner_super_admin', 'manager'])
  );
CREATE POLICY user_roles_owner_manage ON public.user_roles
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin']));

-- Public Catalogue (categories, products, variants, images)
CREATE POLICY categories_public_read ON public.categories
  FOR SELECT USING (is_active = TRUE OR public.has_any_role(ARRAY['owner_super_admin', 'manager']));
CREATE POLICY categories_staff_write ON public.categories
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']));

CREATE POLICY products_public_read ON public.products
  FOR SELECT USING (TRUE);
CREATE POLICY products_staff_write ON public.products
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']));

CREATE POLICY product_variants_public_read ON public.product_variants
  FOR SELECT USING (TRUE);
CREATE POLICY product_variants_staff_write ON public.product_variants
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']));

CREATE POLICY product_images_public_read ON public.product_images
  FOR SELECT USING (TRUE);
CREATE POLICY product_images_staff_write ON public.product_images
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']));

-- Customers & Addresses
CREATE POLICY customers_self_or_staff_select ON public.customers
  FOR SELECT USING (
    profile_id = auth.uid()
    OR public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier'])
  );
CREATE POLICY customers_self_or_staff_update ON public.customers
  FOR UPDATE USING (
    profile_id = auth.uid()
    OR public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier'])
  );

CREATE POLICY addresses_self_or_staff ON public.customer_addresses
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = customer_id AND c.profile_id = auth.uid()
    )
    OR public.has_any_role(ARRAY['owner_super_admin', 'manager'])
  );

-- Orders, Items & History
-- Guest orders are created and tracked exclusively through the Node.js REST API (service_role)
-- so anonymous clients cannot enumerate other customers' orders.
CREATE POLICY orders_owner_or_staff_select ON public.orders
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier', 'kitchen_staff'])
  );
CREATE POLICY orders_staff_update ON public.orders
  FOR UPDATE USING (
    public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier', 'kitchen_staff'])
  );

CREATE POLICY order_items_owner_or_staff_select ON public.order_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id
        AND (
          o.user_id = auth.uid()
          OR public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier', 'kitchen_staff'])
        )
    )
  );

CREATE POLICY order_history_owner_or_staff_select ON public.order_status_history
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id
        AND (
          o.user_id = auth.uid()
          OR public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier', 'kitchen_staff'])
        )
    )
  );

-- Payments & Verifications (Cashier / Manager / Owner only)
CREATE POLICY payments_staff_access ON public.payments
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));
CREATE POLICY payment_verifications_staff_access ON public.payment_verifications
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));

-- Promotions & Usage
CREATE POLICY promotions_staff_or_active_read ON public.promotions
  FOR SELECT USING (
    is_active = TRUE OR public.has_any_role(ARRAY['owner_super_admin', 'manager'])
  );
CREATE POLICY promotions_staff_write ON public.promotions
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']));
CREATE POLICY promotion_usage_staff_read ON public.promotion_usage
  FOR SELECT USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']));

-- Inventory Foundation
CREATE POLICY ingredients_staff_access ON public.ingredients
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']));
CREATE POLICY product_recipes_staff_access ON public.product_recipes
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff', 'kitchen_staff']));
CREATE POLICY inventory_tx_staff_access ON public.inventory_transactions
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']));

-- System Records
CREATE POLICY activity_logs_admin_read ON public.activity_logs
  FOR SELECT USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']));
CREATE POLICY notifications_self_access ON public.notifications
  FOR ALL USING (recipient_user_id = auth.uid());
CREATE POLICY system_settings_read ON public.system_settings
  FOR SELECT USING (is_public = TRUE OR public.has_any_role(ARRAY['owner_super_admin', 'manager']));
CREATE POLICY system_settings_admin_write ON public.system_settings
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']));

-- -----------------------------------------------------------------------------
-- SUPABASE STORAGE BUCKET FOR PRODUCT IMAGES
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY product_images_bucket_public_read ON storage.objects
  FOR SELECT USING (bucket_id = 'product-images');

CREATE POLICY product_images_bucket_staff_insert ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'product-images'
    AND public.has_any_role(ARRAY['owner_super_admin', 'manager'])
  );

CREATE POLICY product_images_bucket_staff_update ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'product-images'
    AND public.has_any_role(ARRAY['owner_super_admin', 'manager'])
  );

CREATE POLICY product_images_bucket_staff_delete ON storage.objects
  FOR DELETE USING (
    bucket_id = 'product-images'
    AND public.has_any_role(ARRAY['owner_super_admin', 'manager'])
  );
