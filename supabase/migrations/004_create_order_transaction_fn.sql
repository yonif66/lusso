-- =============================================================================
-- LUSSO PASTRY - ATOMIC ORDER CREATION TRANSACTIONAL RPC
-- Migration 004: Ensures authoritative backend pricing, availability checks,
--                idempotency, historical snapshots, and status history in one tx
-- =============================================================================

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
  v_discount NUMERIC(12,2) := 0;
  v_delivery_fee NUMERIC(12,2) := 0;
  v_total NUMERIC(12,2) := 0;
  v_promo public.promotions%ROWTYPE;
  v_promo_id UUID := NULL;
BEGIN
  -- 1. Idempotency check (prevent duplicate order submissions)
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

  -- 2. Calculate authoritative subtotal and verify product/variant availability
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

    IF NOT v_product.is_available THEN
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
      v_variant_label := v_variant.label;
    ELSE
      v_unit_price := v_product.base_price_etb;
      v_variant_label := NULL;
    END IF;

    v_subtotal := v_subtotal + (v_unit_price * v_qty);
  END LOOP;

  -- 3. Optional promotion validation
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

    v_promo_id := v_promo.id;
    IF v_promo.discount_type = 'percentage' THEN
      v_discount := ROUND((v_subtotal * (v_promo.discount_value / 100.0)), 2);
    ELSE
      v_discount := LEAST(v_subtotal, v_promo.discount_value);
    END IF;
  END IF;

  v_total := GREATEST(0, v_subtotal - v_discount + v_delivery_fee);

  -- 4. Insert Order
  INSERT INTO public.orders (
    order_reference, tracking_token, idempotency_key,
    customer_id, user_id, guest_name, guest_phone, guest_email,
    fulfillment_method, delivery_address, preferred_time, customer_notes,
    promotion_id, subtotal_etb, delivery_fee_etb, discount_etb, total_etb,
    currency, status, payment_status
  )
  VALUES (
    p_order_reference, p_tracking_token, NULLIF(trim(COALESCE(p_idempotency_key, '')), ''),
    p_customer_id, p_user_id, p_guest_name, p_guest_phone, NULLIF(trim(COALESCE(p_guest_email, '')), ''),
    p_fulfillment_method, NULLIF(trim(COALESCE(p_delivery_address, '')), ''),
    NULLIF(trim(COALESCE(p_preferred_time, '')), ''),
    NULLIF(trim(COALESCE(p_customer_notes, '')), ''),
    v_promo_id, v_subtotal, v_delivery_fee, v_discount, v_total,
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
