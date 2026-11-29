-- =============================================================================
-- LUSSO PASTRY - ADMIN DASHBOARD SUPPORT & DEFAULT CONFIGURATIONS
-- Migration 006
-- =============================================================================

-- Soft-archive flag for products referenced by historical order_items
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_products_archived ON public.products(is_archived);

-- Ensure activity_logs remain immutable for non-service users
DROP POLICY IF EXISTS activity_logs_no_update ON public.activity_logs;
DROP POLICY IF EXISTS activity_logs_no_delete ON public.activity_logs;

-- Seed default configurable system settings (non-destructive)
INSERT INTO public.system_settings (setting_key, setting_value, is_public, description)
VALUES
  (
    'business_profile',
    '{
      "brandName": "Lusso Pastry",
      "tagline": "Italian-Inspired Pasticceria & Espresso Café",
      "branchName": "Summit Fiyel Bet Flagship",
      "addressLine": "Summit Fiyel Bet",
      "cityCountry": "Addis Ababa, Ethiopia",
      "timezone": "Africa/Addis_Ababa",
      "currency": "ETB"
    }'::jsonb,
    TRUE,
    'Core Lusso Pastry branch identity, currency, and timezone.'
  ),
  (
    'contact_info',
    '{
      "phoneLabel": "Phone number to be confirmed",
      "emailLabel": "Contact email to be confirmed",
      "hoursSummary": "Opening hours to be confirmed (Mon – Sat)",
      "hoursWeekend": "Sunday hours to be confirmed",
      "instagramHandle": "Instagram handle pending confirmation",
      "tiktokHandle": "Social channel pending confirmation"
    }'::jsonb,
    TRUE,
    'Customer-facing contact details and opening schedule.'
  ),
  (
    'cms_content',
    '{
      "announcementEnabled": false,
      "announcementText": "",
      "aboutHeadline": "Crafted With Italian Inspiration & Addis Ababa Warmth",
      "aboutIntro": "Lusso Pastry was envisioned as an unhurried Italian-inspired pastry sanctuary in Addis Ababa—where layered tiramisu, handcrafted desserts, and specialty Ethiopian coffee share the same table.",
      "aboutStoryParagraph1": "Our kitchen approaches dessert-making with Italian-inspired pasticceria discipline: balanced sweetness, crisp pastry lamination, silky mascarpone creams, and clean natural finishes without artificial excess.",
      "aboutStoryParagraph2": "Around Summit Fiyel Bet, Lusso Pastry brings together morning pastries, signature tiramisu variations, bespoke celebration cakes, and small-batch gelato alongside carefully dialed Ethiopian single-origin espresso."
    }'::jsonb,
    TRUE,
    'Editable customer-facing copy and homepage announcement banner.'
  ),
  (
    'order_settings',
    '{
      "pickupEnabled": true,
      "deliveryEnabled": true,
      "defaultDeliveryFeeEtb": 0,
      "deliveryFeePolicyStatus": "awaiting_business_approval",
      "taxRateStatus": "awaiting_business_approval",
      "cancellationPolicyStatus": "awaiting_business_approval",
      "autoInventoryDeduction": false,
      "inventoryDeductionStatus": "configurable_manual_default"
    }'::jsonb,
    TRUE,
    'Order fulfillment and policy configuration flags.'
  ),
  (
    'notification_preferences',
    '{
      "notifyNewOrders": true,
      "notifyStatusChanges": true,
      "notifyPendingPayments": true,
      "notifyLowInventory": true
    }'::jsonb,
    FALSE,
    'In-app administrative notification triggers.'
  ),
  (
    'product_display_settings',
    '{
      "showUnavailableProducts": true,
      "heroAutoplayMs": 3600,
      "carouselAutoplayMs": 2500
    }'::jsonb,
    TRUE,
    'Storefront product presentation preferences.'
  )
ON CONFLICT (setting_key) DO NOTHING;

-- Seed initial pantry ingredients foundation if empty so inventory management is ready for testing
INSERT INTO public.ingredients (sku, name, unit, current_stock, reorder_level, unit_cost_etb, is_active)
VALUES
  ('ING-MASC-001', 'Mascarpone Cream Cheese', 'kg', 18.500, 6.000, NULL, TRUE),
  ('ING-ESPR-002', 'Ethiopian Single-Origin Espresso Beans', 'kg', 12.000, 5.000, NULL, TRUE),
  ('ING-SAVO-003', 'Savoiardi Ladyfinger Biscuits', 'packs', 24.000, 10.000, NULL, TRUE),
  ('ING-COCO-004', 'Dark Cocoa Powder', 'kg', 4.500, 3.000, NULL, TRUE),
  ('ING-PIST-005', 'Roasted Pistachio Paste', 'kg', 2.200, 3.000, NULL, TRUE),
  ('ING-CREA-006', 'Fresh Whipping Cream', 'L', 14.000, 8.000, NULL, TRUE)
ON CONFLICT (sku) DO NOTHING;
