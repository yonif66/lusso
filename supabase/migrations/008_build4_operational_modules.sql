-- =============================================================================
-- LUSSO PASTRY - BUILD 4: COMPLETE OPERATIONAL MANAGEMENT SYSTEM
-- Migration 008: Non-destructive schema extensions for:
--   1. Ingredient Categories & Suppliers
--   2. Extended Ingredients & Expanded Inventory Transactions + Idempotency
--   3. Versioned Recipes (recipes, recipe_versions, recipe_version_ingredients)
--   4. Extended Customer CRM status & contact preferences
--   5. Extended Promotions (type, caps, scoping) + Order promotion_snapshot
--   6. Immutable Activity Log module & before/after diffs
--   7. Configurable System Settings defaults + updated create_lusso_order_tx RPC
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. INGREDIENT CATEGORIES & SUPPLIERS
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.ingredient_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_suppliers_active ON public.suppliers(is_active, name);

INSERT INTO public.ingredient_categories (name, description)
VALUES
  ('Dairy & Cream', 'Fresh creams, mascarpone, butter, and dairy bases.'),
  ('Coffee & Espresso', 'Single-origin Ethiopian beans and espresso blends.'),
  ('Dry Goods & Biscuits', 'Ladyfingers, cocoa, flours, sugars, and dry pastry goods.'),
  ('Nuts & Flavors', 'Pistachio paste, caramel, chocolate, and specialty flavorings.'),
  ('Fruit & Produce', 'Fresh berries, passion fruit, citrus, and seasonal produce.')
ON CONFLICT (name) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. EXTEND INGREDIENTS & INVENTORY TRANSACTIONS
-- -----------------------------------------------------------------------------

ALTER TABLE public.ingredients
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.ingredient_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS reorder_quantity NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS storage_info TEXT,
  ADD COLUMN IF NOT EXISTS expiration_date DATE;

CREATE INDEX IF NOT EXISTS idx_ingredients_category ON public.ingredients(category_id);
CREATE INDEX IF NOT EXISTS idx_ingredients_supplier ON public.ingredients(supplier_id);
CREATE INDEX IF NOT EXISTS idx_ingredients_active ON public.ingredients(is_active);

-- Expand transaction_type constraint safely
ALTER TABLE public.inventory_transactions
  DROP CONSTRAINT IF EXISTS inventory_transactions_transaction_type_check;

ALTER TABLE public.inventory_transactions
  ADD CONSTRAINT inventory_transactions_transaction_type_check
  CHECK (
    transaction_type IN (
      'purchase',
      'received',
      'usage',
      'wastage',
      'damaged',
      'expired',
      'return',
      'adjustment',
      'correction'
    )
  );

ALTER TABLE public.inventory_transactions
  ADD COLUMN IF NOT EXISTS unit TEXT,
  ADD COLUMN IF NOT EXISTS previous_stock NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS new_stock NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS reference_number TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE;

CREATE INDEX IF NOT EXISTS idx_inventory_transactions_order ON public.inventory_transactions(reference_order_id) WHERE reference_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_transactions_type ON public.inventory_transactions(transaction_type);

-- -----------------------------------------------------------------------------
-- 3. VERSIONED RECIPES
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.recipes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'approved', 'archived')),
  active_version_id UUID,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recipes_product_id ON public.recipes(product_id);
CREATE INDEX IF NOT EXISTS idx_recipes_status ON public.recipes(status, is_archived);

CREATE TABLE IF NOT EXISTS public.recipe_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id UUID NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  preparation_instructions TEXT NOT NULL DEFAULT '',
  yield_quantity NUMERIC(12, 3) NOT NULL DEFAULT 1 CHECK (yield_quantity > 0),
  yield_unit TEXT NOT NULL DEFAULT 'portion',
  portion_size TEXT,
  estimated_prep_minutes INTEGER CHECK (estimated_prep_minutes IS NULL OR estimated_prep_minutes >= 0),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_review', 'approved', 'archived')),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (recipe_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_recipe_versions_recipe_id ON public.recipe_versions(recipe_id);

CREATE TABLE IF NOT EXISTS public.recipe_version_ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_version_id UUID NOT NULL REFERENCES public.recipe_versions(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (recipe_version_id, ingredient_id)
);

CREATE INDEX IF NOT EXISTS idx_recipe_version_ingredients_version ON public.recipe_version_ingredients(recipe_version_id);

-- -----------------------------------------------------------------------------
-- 4. CUSTOMERS EXTENSIONS
-- -----------------------------------------------------------------------------

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  ADD COLUMN IF NOT EXISTS contact_preferences JSONB NOT NULL DEFAULT '{"allowPhoneContact": true, "allowEmailContact": false}'::jsonb;

-- -----------------------------------------------------------------------------
-- 5. PROMOTIONS & ORDER PROMOTION SNAPSHOT EXTENSIONS
-- -----------------------------------------------------------------------------

ALTER TABLE public.promotions
  ADD COLUMN IF NOT EXISTS promotion_type TEXT NOT NULL DEFAULT 'promo_code'
    CHECK (promotion_type IN ('percentage', 'fixed_etb', 'product_specific', 'category_specific', 'promo_code')),
  ADD COLUMN IF NOT EXISTS max_discount_etb NUMERIC(12, 2) CHECK (max_discount_etb IS NULL OR max_discount_etb >= 0),
  ADD COLUMN IF NOT EXISTS max_uses_per_customer INTEGER CHECK (max_uses_per_customer IS NULL OR max_uses_per_customer > 0),
  ADD COLUMN IF NOT EXISTS applicable_product_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS applicable_category_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS promotion_snapshot JSONB;

-- -----------------------------------------------------------------------------
-- 6. ACTIVITY LOGS EXTENSIONS & IMMUTABILITY HARDENING
-- -----------------------------------------------------------------------------

ALTER TABLE public.activity_logs
  ADD COLUMN IF NOT EXISTS module TEXT,
  ADD COLUMN IF NOT EXISTS previous_value JSONB,
  ADD COLUMN IF NOT EXISTS new_value JSONB;

CREATE INDEX IF NOT EXISTS idx_activity_logs_module ON public.activity_logs(module);
CREATE INDEX IF NOT EXISTS idx_activity_logs_actor ON public.activity_logs(actor_user_id);

-- Revoke update/delete on activity_logs from authenticated/anon roles for immutability
REVOKE UPDATE, DELETE ON public.activity_logs FROM authenticated, anon;

-- -----------------------------------------------------------------------------
-- 7. RLS POLICIES FOR NEW TABLES
-- -----------------------------------------------------------------------------

ALTER TABLE public.ingredient_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_version_ingredients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ingredient_categories_staff_read ON public.ingredient_categories;
CREATE POLICY ingredient_categories_staff_read ON public.ingredient_categories
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff', 'kitchen_staff']));

DROP POLICY IF EXISTS ingredient_categories_staff_write ON public.ingredient_categories;
CREATE POLICY ingredient_categories_staff_write ON public.ingredient_categories
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']))
  WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']));

DROP POLICY IF EXISTS suppliers_staff_read ON public.suppliers;
CREATE POLICY suppliers_staff_read ON public.suppliers
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']));

DROP POLICY IF EXISTS suppliers_staff_write ON public.suppliers;
CREATE POLICY suppliers_staff_write ON public.suppliers
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']))
  WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']));

DROP POLICY IF EXISTS recipes_staff_read ON public.recipes;
CREATE POLICY recipes_staff_read ON public.recipes
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff', 'kitchen_staff']));

DROP POLICY IF EXISTS recipes_staff_write ON public.recipes;
CREATE POLICY recipes_staff_write ON public.recipes
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']))
  WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']));

DROP POLICY IF EXISTS recipe_versions_staff_read ON public.recipe_versions;
CREATE POLICY recipe_versions_staff_read ON public.recipe_versions
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff', 'kitchen_staff']));

DROP POLICY IF EXISTS recipe_versions_staff_write ON public.recipe_versions;
CREATE POLICY recipe_versions_staff_write ON public.recipe_versions
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']))
  WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']));

DROP POLICY IF EXISTS recipe_version_ingredients_staff_read ON public.recipe_version_ingredients;
CREATE POLICY recipe_version_ingredients_staff_read ON public.recipe_version_ingredients
  FOR SELECT TO authenticated
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff', 'kitchen_staff']));

DROP POLICY IF EXISTS recipe_version_ingredients_staff_write ON public.recipe_version_ingredients;
CREATE POLICY recipe_version_ingredients_staff_write ON public.recipe_version_ingredients
  FOR ALL TO authenticated
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']))
  WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'inventory_staff']));

-- -----------------------------------------------------------------------------
-- 8. SEED BUILD 4 SYSTEM SETTINGS (NON-DESTRUCTIVE)
-- -----------------------------------------------------------------------------

INSERT INTO public.system_settings (setting_key, setting_value, is_public, description)
VALUES
  (
    'regional_settings',
    '{
      "currency": "ETB",
      "currencySymbol": "ETB",
      "timezone": "Africa/Addis_Ababa",
      "dateFormat": "DD MMM YYYY, HH:mm"
    }'::jsonb,
    TRUE,
    'Regional currency and Addis Ababa timezone formatting defaults.'
  ),
  (
    'inventory_settings',
    '{
      "lowStockAlertThresholdMode": "per_ingredient_reorder_level",
      "stockDeductionTrigger": "disabled",
      "allowNegativeStockOnManualAdjustment": false,
      "reverseStockOnOrderCancel": true
    }'::jsonb,
    FALSE,
    'Inventory consumption trigger (disabled until kitchen/owner enables) and stock safety rules.'
  ),
  (
    'promotion_settings',
    '{
      "allowPromoCodes": true,
      "allowDiscountStacking": false,
      "maxSingleDiscountPct": 100
    }'::jsonb,
    TRUE,
    'Promotional code acceptance and stacking policy.'
  ),
  (
    'notification_settings',
    '{
      "inAppNotificationsEnabled": true,
      "smsNotificationsEnabled": false,
      "emailNotificationsEnabled": false,
      "smsIntegrationStatus": "inactive_credentials_required",
      "emailIntegrationStatus": "inactive_credentials_required"
    }'::jsonb,
    FALSE,
    'Notification channel status. External SMS/email remain inactive until provider credentials are configured.'
  )
ON CONFLICT (setting_key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 9. UPDATE ORDER CREATION RPC WITH PROMOTION SCOPING, CAPS, & SNAPSHOT
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_lusso_order_tx(
  p_order_reference TEXT,
  p_tracking_token TEXT,
  p_idempotency_key TEXT,
  p_user_id UUID,
  p_customer_id UUID,
  p_guest_name TEXT,
  p_guest_phone TEXT,
  p_guest_email TEXT,
  p_fulfillment_method TEXT,
  p_delivery_address TEXT,
  p_preferred_time TEXT,
  p_customer_notes TEXT,
  p_promotion_code TEXT,
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_order public.orders%ROWTYPE;
  v_order_id UUID;
  v_item JSONB;
  v_product public.products%ROWTYPE;
  v_variant public.product_variants%ROWTYPE;
  v_unit_price NUMERIC(12,2);
  v_variant_label TEXT;
  v_qty INTEGER;
  v_line_total NUMERIC(12,2);
  v_subtotal NUMERIC(12,2) := 0;
  v_eligible_subtotal NUMERIC(12,2) := 0;
  v_discount NUMERIC(12,2) := 0;
  v_delivery_fee NUMERIC(12,2) := 0;
  v_total NUMERIC(12,2) := 0;
  v_promo public.promotions%ROWTYPE;
  v_promo_id UUID := NULL;
  v_promo_snapshot JSONB := NULL;
  v_customer_uses INTEGER := 0;
  v_order_settings JSONB;
BEGIN
  -- 1. Idempotency check
  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_existing_order
    FROM public.orders
    WHERE idempotency_key = p_idempotency_key
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'deduplicated', TRUE,
        'order_id', v_existing_order.id,
        'order_reference', v_existing_order.order_reference,
        'tracking_token', v_existing_order.tracking_token
      );
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'ORDER_EMPTY: Order must contain at least one item.';
  END IF;

  -- 2. Authoritative subtotal & availability check
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_item ->> 'quantity')::INTEGER, 0);
    IF v_qty <= 0 OR v_qty > 50 THEN
      RAISE EXCEPTION 'INVALID_QUANTITY: Quantity must be between 1 and 50.';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item ->> 'productId')::UUID
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'PRODUCT_NOT_FOUND: Product % does not exist.', (v_item ->> 'productId');
    END IF;

    IF NOT v_product.is_available OR v_product.is_archived THEN
      RAISE EXCEPTION 'PRODUCT_UNAVAILABLE: % is currently unavailable.', v_product.name;
    END IF;

    IF v_item ->> 'variantId' IS NOT NULL AND length(v_item ->> 'variantId') > 0 THEN
      SELECT * INTO v_variant
      FROM public.product_variants
      WHERE id = (v_item ->> 'variantId')::UUID
        AND product_id = v_product.id
      FOR SHARE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'VARIANT_NOT_FOUND: Selected option not found for %.', v_product.name;
      END IF;

      IF NOT v_variant.is_available THEN
        RAISE EXCEPTION 'VARIANT_UNAVAILABLE: % (% ) is currently unavailable.', v_product.name, v_variant.label;
      END IF;

      v_unit_price := v_variant.price_etb;
    ELSE
      v_unit_price := v_product.base_price_etb;
    END IF;

    v_subtotal := v_subtotal + (v_unit_price * v_qty);
  END LOOP;

  -- Delivery fee from system_settings if configured & delivery chosen
  IF p_fulfillment_method = 'delivery' THEN
    SELECT setting_value INTO v_order_settings
    FROM public.system_settings
    WHERE setting_key = 'order_settings'
    LIMIT 1;
    IF v_order_settings IS NOT NULL AND (v_order_settings ->> 'defaultDeliveryFeeEtb') IS NOT NULL THEN
      v_delivery_fee := GREATEST(0, COALESCE((v_order_settings ->> 'defaultDeliveryFeeEtb')::NUMERIC(12,2), 0));
    END IF;
  END IF;

  -- 3. Authoritative promotion validation + product/category scope + caps
  IF p_promotion_code IS NOT NULL AND length(trim(p_promotion_code)) > 0 THEN
    SELECT * INTO v_promo
    FROM public.promotions
    WHERE UPPER(code) = UPPER(trim(p_promotion_code))
      AND is_active = TRUE
      AND (starts_at IS NULL OR starts_at <= NOW())
      AND (ends_at IS NULL OR ends_at >= NOW())
      AND (max_uses IS NULL OR uses_count < max_uses)
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'INVALID_PROMOTION: Promotion code is invalid or expired.';
    END IF;

    IF v_subtotal < v_promo.min_order_etb THEN
      RAISE EXCEPTION 'PROMOTION_MIN_ORDER: Minimum order of ETB % required.', v_promo.min_order_etb;
    END IF;

    IF v_promo.max_uses_per_customer IS NOT NULL AND p_customer_id IS NOT NULL THEN
      SELECT COUNT(*) INTO v_customer_uses
      FROM public.promotion_usage
      WHERE promotion_id = v_promo.id AND customer_id = p_customer_id;

      IF v_customer_uses >= v_promo.max_uses_per_customer THEN
        RAISE EXCEPTION 'PROMOTION_CUSTOMER_LIMIT: You have reached the usage limit for this promotion.';
      END IF;
    END IF;

    -- Eligible subtotal based on product/category scoping
    IF jsonb_array_length(COALESCE(v_promo.applicable_product_ids, '[]'::jsonb)) = 0
       AND jsonb_array_length(COALESCE(v_promo.applicable_category_ids, '[]'::jsonb)) = 0 THEN
      v_eligible_subtotal := v_subtotal;
    ELSE
      FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
      LOOP
        v_qty := COALESCE((v_item ->> 'quantity')::INTEGER, 0);
        SELECT * INTO v_product FROM public.products WHERE id = (v_item ->> 'productId')::UUID;
        IF v_item ->> 'variantId' IS NOT NULL AND length(v_item ->> 'variantId') > 0 THEN
          SELECT * INTO v_variant FROM public.product_variants WHERE id = (v_item ->> 'variantId')::UUID;
          v_unit_price := v_variant.price_etb;
        ELSE
          v_unit_price := v_product.base_price_etb;
        END IF;

        IF (v_promo.applicable_product_ids ? v_product.id::TEXT)
           OR (v_promo.applicable_category_ids ? v_product.category_id::TEXT) THEN
          v_eligible_subtotal := v_eligible_subtotal + (v_unit_price * v_qty);
        END IF;
      END LOOP;

      IF v_eligible_subtotal <= 0 THEN
        RAISE EXCEPTION 'PROMOTION_NOT_APPLICABLE: This promotion does not apply to the selected items.';
      END IF;
    END IF;

    v_promo_id := v_promo.id;
    IF v_promo.discount_type = 'percentage' THEN
      v_discount := ROUND((v_eligible_subtotal * (v_promo.discount_value / 100.0)), 2);
    ELSE
      v_discount := LEAST(v_eligible_subtotal, v_promo.discount_value);
    END IF;

    IF v_promo.max_discount_etb IS NOT NULL AND v_promo.max_discount_etb >= 0 THEN
      v_discount := LEAST(v_discount, v_promo.max_discount_etb);
    END IF;

    v_discount := LEAST(v_subtotal, GREATEST(0, v_discount));

    v_promo_snapshot := jsonb_build_object(
      'promotionId', v_promo.id,
      'code', v_promo.code,
      'name', v_promo.name,
      'promotionType', v_promo.promotion_type,
      'discountType', v_promo.discount_type,
      'discountValue', v_promo.discount_value,
      'discountAppliedEtb', v_discount
    );
  END IF;

  v_total := GREATEST(0, v_subtotal - v_discount + v_delivery_fee);

  -- 4. Insert Order
  INSERT INTO public.orders (
    order_reference, tracking_token, idempotency_key,
    customer_id, user_id, guest_name, guest_phone, guest_email,
    fulfillment_method, delivery_address, preferred_time, customer_notes,
    promotion_id, promotion_snapshot, subtotal_etb, delivery_fee_etb, discount_etb, total_etb,
    currency, status, payment_status
  )
  VALUES (
    p_order_reference, p_tracking_token, NULLIF(trim(COALESCE(p_idempotency_key, '')), ''),
    p_customer_id, p_user_id, p_guest_name, p_guest_phone, NULLIF(trim(COALESCE(p_guest_email, '')), ''),
    p_fulfillment_method, NULLIF(trim(COALESCE(p_delivery_address, '')), ''),
    NULLIF(trim(COALESCE(p_preferred_time, '')), ''),
    NULLIF(trim(COALESCE(p_customer_notes, '')), ''),
    v_promo_id, v_promo_snapshot, v_subtotal, v_delivery_fee, v_discount, v_total,
    'ETB', 'pending', 'unpaid'
  )
  RETURNING id INTO v_order_id;

  -- 5. Insert Order Item Snapshots
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item ->> 'quantity')::INTEGER;
    SELECT * INTO v_product FROM public.products WHERE id = (v_item ->> 'productId')::UUID;

    IF v_item ->> 'variantId' IS NOT NULL AND length(v_item ->> 'variantId') > 0 THEN
      SELECT * INTO v_variant FROM public.product_variants WHERE id = (v_item ->> 'variantId')::UUID;
      v_unit_price := v_variant.price_etb;
      v_variant_label := v_variant.label;
    ELSE
      v_unit_price := v_product.base_price_etb;
      v_variant_label := NULL;
    END IF;

    v_line_total := v_unit_price * v_qty;

    INSERT INTO public.order_items (
      order_id, product_id, variant_id,
      product_name_snapshot, variant_label_snapshot,
      unit_price_etb_snapshot, quantity, line_total_etb
    )
    VALUES (
      v_order_id, v_product.id, NULLIF(v_item ->> 'variantId', '')::UUID,
      v_product.name, v_variant_label,
      v_unit_price, v_qty, v_line_total
    );
  END LOOP;

  -- 6. Promotion usage & initial order status history
  IF v_promo_id IS NOT NULL THEN
    INSERT INTO public.promotion_usage (promotion_id, order_id, customer_id, discount_applied_etb)
    VALUES (v_promo_id, v_order_id, p_customer_id, v_discount);

    UPDATE public.promotions
    SET uses_count = uses_count + 1
    WHERE id = v_promo_id;
  END IF;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
  VALUES (v_order_id, NULL, 'pending', p_user_id, 'Order submitted and awaiting confirmation.');

  RETURN jsonb_build_object(
    'deduplicated', FALSE,
    'order_id', v_order_id,
    'order_reference', p_order_reference,
    'tracking_token', p_tracking_token
  );
END;
$$;
