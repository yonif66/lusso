-- =============================================================================
-- LUSSO PASTRY - ETHIOPIAN MULTIPLE PAYMENT METHODS, DEMO ISOLATION,
--                EXPENSES, REFUNDS & DAILY CASHIER CLOSING SYSTEM
-- Migration 010
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. CONFIGURABLE PAYMENT PROVIDERS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('cash', 'bank_transfer', 'mobile_money')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  requires_reference BOOLEAN NOT NULL DEFAULT TRUE,
  requires_verification BOOLEAN NOT NULL DEFAULT TRUE,
  instructions TEXT,
  notes TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  demo_weight NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (demo_weight >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_providers_active_order
  ON public.payment_providers(is_active, display_order);

-- Seed core Ethiopian café payment methods idempotently
INSERT INTO public.payment_providers (
  code,
  name,
  category,
  is_active,
  requires_reference,
  requires_verification,
  instructions,
  notes,
  display_order,
  demo_weight
)
VALUES
  (
    'cash',
    'Cash',
    'cash',
    TRUE,
    FALSE,
    FALSE,
    'Collect physical ETB banknotes/coins at the front counter and count into cash drawer.',
    'Physical cash collected at counter. Included in physical daily cash drawer reconciliation.',
    1,
    42.00
  ),
  (
    'cbe',
    'Commercial Bank of Ethiopia (CBE)',
    'bank_transfer',
    TRUE,
    TRUE,
    TRUE,
    'Record CBE transfer reference / FT number. Must be verified against CBE statement before settlement.',
    'Electronic bank transfer. Tracked separately from physical cash.',
    2,
    25.00
  ),
  (
    'awash_bank',
    'Awash Bank',
    'bank_transfer',
    TRUE,
    TRUE,
    TRUE,
    'Record Awash Bank transfer reference. Must be verified against Awash Bank record.',
    'Electronic bank transfer. Tracked separately from physical cash.',
    3,
    11.00
  ),
  (
    'telebirr',
    'Telebirr',
    'mobile_money',
    TRUE,
    TRUE,
    TRUE,
    'Record Telebirr transaction ID. Must be verified against Telebirr merchant SMS/portal.',
    'Mobile money collection. Tracked separately from physical cash.',
    4,
    22.00
  )
ON CONFLICT (code) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. DEMO DATA ISOLATION COLUMNS
-- -----------------------------------------------------------------------------
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.promotions
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.inventory_transactions
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_customers_is_demo ON public.customers(is_demo);
CREATE INDEX IF NOT EXISTS idx_promotions_is_demo ON public.promotions(is_demo);
CREATE INDEX IF NOT EXISTS idx_orders_is_demo_created ON public.orders(is_demo, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_is_demo_date ON public.payments(is_demo, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_inv_tx_is_demo ON public.inventory_transactions(is_demo);

-- -----------------------------------------------------------------------------
-- 3. EXTEND ORDERS & PAYMENTS FOR MULTIPLE PROVIDERS, STATUSES & REFUNDS
-- -----------------------------------------------------------------------------
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_payment_status_check;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_payment_status_check CHECK (
    payment_status IN (
      'unpaid',
      'pending',
      'partially_paid',
      'paid',
      'rejected',
      'failed',
      'refunded',
      'partially_refunded',
      'reversed'
    )
  );

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS provider_id UUID REFERENCES public.payment_providers(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS payment_category TEXT NOT NULL DEFAULT 'bank_transfer'
    CHECK (payment_category IN ('cash', 'bank_transfer', 'mobile_money')),
  ADD COLUMN IF NOT EXISTS refunded_amount_etb NUMERIC(12, 2) NOT NULL DEFAULT 0
    CHECK (refunded_amount_etb >= 0),
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE;

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_payment_status_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_payment_status_check CHECK (
    payment_status IN (
      'pending',
      'pending_verification',
      'verified',
      'partially_paid',
      'paid',
      'rejected',
      'failed',
      'refunded',
      'partially_refunded',
      'reversed'
    )
  );

-- Backfill existing payment rows safely
UPDATE public.payments p
SET
  provider_id = COALESCE(
    p.provider_id,
    (
      SELECT pp.id
      FROM public.payment_providers pp
      WHERE (lower(p.payment_method) LIKE '%cash%' AND pp.code = 'cash')
         OR (lower(p.payment_method) LIKE '%cbe%' AND pp.code = 'cbe')
         OR (lower(p.payment_method) LIKE '%awash%' AND pp.code = 'awash_bank')
         OR (lower(p.payment_method) LIKE '%telebirr%' AND pp.code = 'telebirr')
      LIMIT 1
    )
  ),
  payment_category = CASE
    WHEN lower(p.payment_method) LIKE '%cash%' THEN 'cash'
    WHEN lower(p.payment_method) LIKE '%telebirr%' OR lower(p.payment_method) LIKE '%mpesa%' THEN 'mobile_money'
    ELSE 'bank_transfer'
  END
WHERE p.provider_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_payments_provider_date ON public.payments(provider_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_payments_category_status ON public.payments(payment_category, payment_status);

-- -----------------------------------------------------------------------------
-- 4. PAYMENT REFUNDS & REVERSALS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  provider_id UUID REFERENCES public.payment_providers(id) ON DELETE RESTRICT,
  payment_method TEXT NOT NULL,
  payment_category TEXT NOT NULL CHECK (payment_category IN ('cash', 'bank_transfer', 'mobile_money')),
  amount_etb NUMERIC(12, 2) NOT NULL CHECK (amount_etb > 0),
  refund_type TEXT NOT NULL CHECK (refund_type IN ('refund', 'partial_refund', 'reversal')),
  reason TEXT NOT NULL,
  reference_number TEXT,
  refunded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  refunded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_refunds_payment ON public.payment_refunds(payment_id);
CREATE INDEX IF NOT EXISTS idx_payment_refunds_order ON public.payment_refunds(order_id);
CREATE INDEX IF NOT EXISTS idx_payment_refunds_date ON public.payment_refunds(refunded_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_refunds_demo ON public.payment_refunds(is_demo);

-- -----------------------------------------------------------------------------
-- 5. OPERATING EXPENSES (BY PAYMENT METHOD: CASH VS ELECTRONIC)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_date DATE NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_etb NUMERIC(12, 2) NOT NULL CHECK (amount_etb > 0),
  provider_id UUID REFERENCES public.payment_providers(id) ON DELETE RESTRICT,
  payment_method TEXT NOT NULL,
  payment_category TEXT NOT NULL CHECK (payment_category IN ('cash', 'bank_transfer', 'mobile_money')),
  reference_number TEXT,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expenses_date ON public.expenses(expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_category_method ON public.expenses(payment_category, payment_method);
CREATE INDEX IF NOT EXISTS idx_expenses_demo ON public.expenses(is_demo);

-- -----------------------------------------------------------------------------
-- 6. CASHIER REGISTER SESSIONS & CASH MOVEMENTS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cashier_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_date DATE NOT NULL,
  opened_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  opening_float_etb NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (opening_float_etb >= 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (
    status IN ('open', 'closing_submitted', 'approved', 'rejected', 'correction_requested')
  ),
  notes TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cashier_sessions_date ON public.cashier_sessions(business_date DESC);
CREATE INDEX IF NOT EXISTS idx_cashier_sessions_demo ON public.cashier_sessions(is_demo);

CREATE TABLE IF NOT EXISTS public.cash_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.cashier_sessions(id) ON DELETE CASCADE,
  business_date DATE NOT NULL,
  movement_type TEXT NOT NULL CHECK (
    movement_type IN ('other_cash_in', 'cash_drop', 'cash_withdrawal', 'petty_cash')
  ),
  amount_etb NUMERIC(12, 2) NOT NULL CHECK (amount_etb > 0),
  reason TEXT NOT NULL,
  reference_number TEXT,
  performed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cash_movements_session ON public.cash_movements(session_id);
CREATE INDEX IF NOT EXISTS idx_cash_movements_date ON public.cash_movements(business_date DESC);
CREATE INDEX IF NOT EXISTS idx_cash_movements_demo ON public.cash_movements(is_demo);

-- -----------------------------------------------------------------------------
-- 7. DAILY CLOSING REPORTS & FINANCIAL ADJUSTMENTS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_closing_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_date DATE NOT NULL,
  session_id UUID REFERENCES public.cashier_sessions(id) ON DELETE RESTRICT,
  cashier_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'submitted', 'approved', 'rejected', 'correction_requested')
  ),
  opening_float_etb NUMERIC(12, 2) NOT NULL DEFAULT 0,
  verified_cash_sales_etb NUMERIC(12, 2) NOT NULL DEFAULT 0,
  other_cash_in_etb NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cash_refunds_etb NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cash_expenses_etb NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cash_drops_withdrawals_etb NUMERIC(12, 2) NOT NULL DEFAULT 0,
  expected_closing_cash_etb NUMERIC(12, 2) NOT NULL DEFAULT 0,
  actual_counted_cash_etb NUMERIC(12, 2),
  cash_difference_etb NUMERIC(12, 2),
  completed_order_sales_etb NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_verified_collections_etb NUMERIC(12, 2) NOT NULL DEFAULT 0,
  provider_breakdown_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  cashier_notes TEXT,
  submitted_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  snapshot_locked_at TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_daily_closing_date ON public.daily_closing_reports(business_date DESC);
CREATE INDEX IF NOT EXISTS idx_daily_closing_status ON public.daily_closing_reports(status);
CREATE INDEX IF NOT EXISTS idx_daily_closing_demo ON public.daily_closing_reports(is_demo);

CREATE TABLE IF NOT EXISTS public.financial_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  closing_report_id UUID NOT NULL REFERENCES public.daily_closing_reports(id) ON DELETE CASCADE,
  adjustment_type TEXT NOT NULL CHECK (
    adjustment_type IN ('cash_correction', 'provider_correction', 'fee_adjustment', 'write_off', 'other')
  ),
  amount_etb NUMERIC(12, 2) NOT NULL,
  reason TEXT NOT NULL,
  authorized_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_financial_adjustments_closing ON public.financial_adjustments(closing_report_id);

-- -----------------------------------------------------------------------------
-- 8. ROW LEVEL SECURITY POLICIES FOR NEW TABLES
-- -----------------------------------------------------------------------------
ALTER TABLE public.payment_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashier_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_closing_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_adjustments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_providers_staff_read ON public.payment_providers;
CREATE POLICY payment_providers_staff_read ON public.payment_providers
  FOR SELECT USING (
    is_active = TRUE OR public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier'])
  );

DROP POLICY IF EXISTS payment_providers_owner_write ON public.payment_providers;
CREATE POLICY payment_providers_owner_write ON public.payment_providers
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin']));

DROP POLICY IF EXISTS payment_refunds_staff_read ON public.payment_refunds;
CREATE POLICY payment_refunds_staff_read ON public.payment_refunds
  FOR SELECT USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));

DROP POLICY IF EXISTS payment_refunds_manager_write ON public.payment_refunds;
CREATE POLICY payment_refunds_manager_write ON public.payment_refunds
  FOR INSERT WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager']));

DROP POLICY IF EXISTS expenses_staff_read ON public.expenses;
CREATE POLICY expenses_staff_read ON public.expenses
  FOR SELECT USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));

DROP POLICY IF EXISTS expenses_staff_insert ON public.expenses;
CREATE POLICY expenses_staff_insert ON public.expenses
  FOR INSERT WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));

DROP POLICY IF EXISTS expenses_manager_update ON public.expenses;
CREATE POLICY expenses_manager_update ON public.expenses
  FOR UPDATE USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']));

DROP POLICY IF EXISTS cashier_sessions_staff_all ON public.cashier_sessions;
CREATE POLICY cashier_sessions_staff_all ON public.cashier_sessions
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));

DROP POLICY IF EXISTS cash_movements_staff_all ON public.cash_movements;
CREATE POLICY cash_movements_staff_all ON public.cash_movements
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));

DROP POLICY IF EXISTS daily_closing_reports_staff_read ON public.daily_closing_reports;
CREATE POLICY daily_closing_reports_staff_read ON public.daily_closing_reports
  FOR SELECT USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));

DROP POLICY IF EXISTS daily_closing_reports_cashier_write ON public.daily_closing_reports;
CREATE POLICY daily_closing_reports_cashier_write ON public.daily_closing_reports
  FOR INSERT WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));

DROP POLICY IF EXISTS daily_closing_reports_review_update ON public.daily_closing_reports;
CREATE POLICY daily_closing_reports_review_update ON public.daily_closing_reports
  FOR UPDATE USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));

DROP POLICY IF EXISTS financial_adjustments_read ON public.financial_adjustments;
CREATE POLICY financial_adjustments_read ON public.financial_adjustments
  FOR SELECT USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));

DROP POLICY IF EXISTS financial_adjustments_owner_write ON public.financial_adjustments;
CREATE POLICY financial_adjustments_owner_write ON public.financial_adjustments
  FOR ALL USING (public.has_any_role(ARRAY['owner_super_admin']));
