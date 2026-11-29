-- =============================================================================
-- LUSSO PASTRY - SECURITY HARDENING & RLS ALIGNMENT
-- Migration 012:
--   1. Tighten profiles self-update WITH CHECK
--   2. Restrict financial & closing approval mutations in RLS to authorized roles
--   3. Lock newsletter_subscribers mutations to service_role and read/manage to Owner/Manager
--   4. Create contact_inquiries table for rate-limited public contact submissions
-- =============================================================================

-- 1. Profiles self-update explicit WITH CHECK
DROP POLICY IF EXISTS profiles_self_update ON public.profiles;
CREATE POLICY profiles_self_update ON public.profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 2. Tighten orders direct RLS update: staff transitions only (or service_role)
DROP POLICY IF EXISTS orders_staff_update ON public.orders;
CREATE POLICY orders_staff_update ON public.orders
  FOR UPDATE
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier', 'kitchen_staff']))
  WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier', 'kitchen_staff']));

-- Prevent non-owner/non-manager direct client modifications of payment_verifications approvals
DROP POLICY IF EXISTS payment_verifications_staff_access ON public.payment_verifications;
CREATE POLICY payment_verifications_staff_read ON public.payment_verifications
  FOR SELECT
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));
CREATE POLICY payment_verifications_staff_insert ON public.payment_verifications
  FOR INSERT
  WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager', 'cashier']));
CREATE POLICY payment_verifications_manager_update ON public.payment_verifications
  FOR UPDATE
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']))
  WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager']));

-- 3. Tighten Daily Closing Reports RLS so cashiers cannot self-approve reports directly
DROP POLICY IF EXISTS daily_closing_reports_review_update ON public.daily_closing_reports;
CREATE POLICY daily_closing_reports_cashier_submit_update ON public.daily_closing_reports
  FOR UPDATE
  USING (
    public.has_any_role(ARRAY['owner_super_admin', 'manager'])
    OR (
      public.has_any_role(ARRAY['cashier'])
      AND status IN ('draft', 'submitted', 'correction_requested')
    )
  )
  WITH CHECK (
    public.has_any_role(ARRAY['owner_super_admin'])
    OR (
      public.has_any_role(ARRAY['manager'])
      AND status IN ('draft', 'submitted', 'rejected', 'correction_requested')
    )
    OR (
      public.has_any_role(ARRAY['cashier'])
      AND status IN ('draft', 'submitted')
    )
  );

-- 4. Lock newsletter_subscribers updates/deletes to Owner/Manager (service_role bypasses RLS for public subscribe/unsubscribe)
DROP POLICY IF EXISTS newsletter_subscribers_admin_manage ON public.newsletter_subscribers;
CREATE POLICY newsletter_subscribers_admin_manage
  ON public.newsletter_subscribers
  FOR ALL
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']))
  WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager']));

-- 5. Contact Inquiries table (submissions validated/rate-limited in REST API using service_role)
CREATE TABLE IF NOT EXISTS public.contact_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  subject TEXT NOT NULL DEFAULT 'General Inquiry',
  message TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'contact_page',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'archived')),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contact_inquiries_created ON public.contact_inquiries(created_at DESC);

DROP TRIGGER IF EXISTS trg_contact_inquiries_updated_at ON public.contact_inquiries;
CREATE TRIGGER trg_contact_inquiries_updated_at
  BEFORE UPDATE ON public.contact_inquiries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.contact_inquiries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS contact_inquiries_admin_access ON public.contact_inquiries;
CREATE POLICY contact_inquiries_admin_access
  ON public.contact_inquiries
  FOR ALL
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']))
  WITH CHECK (public.has_any_role(ARRAY['owner_super_admin', 'manager']));

-- 6. Seed default legal_settings row (idempotent)
INSERT INTO public.system_settings (setting_key, setting_value, is_public, description)
VALUES (
  'legal_settings',
  '{
    "legalEntityName": "Lusso Pastry [Requires Business Confirmation & Legal Review]",
    "registeredAddress": "Summit Fiyel Bet, Addis Ababa, Ethiopia [Street/Building Details Require Confirmation]",
    "privacyContactEmail": "Pending confirmation via 0911153845 / 0920654828 [Requires Legal Review]",
    "privacyReviewStatus": "requires_legal_review",
    "orderDataRetentionNote": "Retained for order fulfillment, financial reconciliation, and accounting audit integrity unless deletion is requested and permitted by law [Requires Legal Review].",
    "inquiryRetentionNote": "Contact inquiries are retained only as long as needed to respond and coordinate customer requests [Requires Legal Review].",
    "cancellationAndRefundNotice": "Order modifications, cancellations, or refund requests must be coordinated directly with Lusso Pastry staff via 0911153845 or 0920654828 prior to preparation [Requires Business/Legal Review].",
    "deliveryCoordinationNotice": "Addis Ababa delivery availability, dispatch timing, and applicable delivery fees are confirmed directly by our team upon order review [Requires Business Confirmation]."
  }'::jsonb,
  TRUE,
  'Business legal entity, registered address, privacy contact, retention schedules, and customer terms notices.'
)
ON CONFLICT (setting_key) DO NOTHING;

