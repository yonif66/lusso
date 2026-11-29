-- =============================================================================
-- LUSSO PASTRY - NEWSLETTER SUBSCRIBERS & STRUCTURED OPENING HOURS
-- Migration 009:
--   1. newsletter_subscribers table with explicit opt-in consent & RLS
--   2. Structured unconfirmed opening_hours row in system_settings (Africa/Addis_Ababa)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. NEWSLETTER SUBSCRIBERS
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'subscribed' CHECK (status IN ('subscribed', 'unsubscribed')),
  consent_given BOOLEAN NOT NULL DEFAULT TRUE,
  consent_text TEXT NOT NULL DEFAULT 'I agree to receive occasional updates and seasonal offerings from Lusso Pastry.',
  source TEXT NOT NULL DEFAULT 'footer',
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  subscribed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_newsletter_subscribers_email_lower
  ON public.newsletter_subscribers (lower(trim(email)));

CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_status
  ON public.newsletter_subscribers (status, subscribed_at DESC);

DROP TRIGGER IF EXISTS trg_newsletter_subscribers_updated_at ON public.newsletter_subscribers;
CREATE TRIGGER trg_newsletter_subscribers_updated_at
  BEFORE UPDATE ON public.newsletter_subscribers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS newsletter_subscribers_admin_read ON public.newsletter_subscribers;
CREATE POLICY newsletter_subscribers_admin_read
  ON public.newsletter_subscribers
  FOR SELECT
  USING (public.has_any_role(ARRAY['owner_super_admin', 'manager']));

-- -----------------------------------------------------------------------------
-- 2. STRUCTURED OPENING HOURS SETTING (UNCONFIRMED BY DEFAULT)
-- -----------------------------------------------------------------------------

INSERT INTO public.system_settings (setting_key, setting_value, is_public, description)
VALUES (
  'opening_hours',
  jsonb_build_object(
    'isConfirmed', false,
    'timezone', 'Africa/Addis_Ababa',
    'note', 'Opening hours coming soon',
    'days', jsonb_build_array(
      jsonb_build_object('day', 'monday', 'label', 'Monday', 'isClosed', false, 'openTime', null, 'closeTime', null),
      jsonb_build_object('day', 'tuesday', 'label', 'Tuesday', 'isClosed', false, 'openTime', null, 'closeTime', null),
      jsonb_build_object('day', 'wednesday', 'label', 'Wednesday', 'isClosed', false, 'openTime', null, 'closeTime', null),
      jsonb_build_object('day', 'thursday', 'label', 'Thursday', 'isClosed', false, 'openTime', null, 'closeTime', null),
      jsonb_build_object('day', 'friday', 'label', 'Friday', 'isClosed', false, 'openTime', null, 'closeTime', null),
      jsonb_build_object('day', 'saturday', 'label', 'Saturday', 'isClosed', false, 'openTime', null, 'closeTime', null),
      jsonb_build_object('day', 'sunday', 'label', 'Sunday', 'isClosed', false, 'openTime', null, 'closeTime', null)
    )
  ),
  TRUE,
  'Structured weekly opening hours for Summit Fiyel Bet storefront and footer. Remains unconfirmed until management publishes official hours.'
)
ON CONFLICT (setting_key) DO NOTHING;
