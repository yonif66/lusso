-- =============================================================================
-- LUSSO PASTRY - INITIAL ROLES, SYSTEM SETTINGS & SAMPLE CATALOGUE SEED
-- Migration 003
-- =============================================================================

-- 1. System Roles
INSERT INTO public.roles (code, name, description)
VALUES
  ('owner_super_admin', 'Owner / Super Admin', 'Full administrative control over Lusso Pastry operations and security.'),
  ('manager', 'Manager', 'Operational oversight of menu, orders, payments, staff, and inventory.'),
  ('cashier', 'Cashier', 'Front-counter order handling, payment recording, and payment verification.'),
  ('kitchen_staff', 'Kitchen / Preparation Staff', 'Order preparation workflow and status progression.'),
  ('inventory_staff', 'Inventory Staff', 'Ingredient stock tracking, movements, and recipe oversight.'),
  ('customer', 'Customer', 'Registered café guest with optional saved profile and order history.')
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description;

-- 2. Configurable System Settings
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
    'Public business identity and branch location details.'
  ),
  (
    'fulfillment_policy',
    '{
      "pickupEnabled": true,
      "deliveryEnabled": true,
      "defaultDeliveryFeeEtb": 0,
      "deliveryFeePolicyPendingConfirmation": true
    }'::jsonb,
    TRUE,
    'Configurable pickup and delivery rules pending client policy confirmation.'
  )
ON CONFLICT (setting_key) DO NOTHING;

-- 3. Categories & Sample Catalogue (development seed)
INSERT INTO public.categories (id, slug, name, description, display_order, is_active)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'tiramisu-and-desserts', 'Tiramisu & Desserts', 'Signature mascarpone and Ethiopian espresso creations layered daily in our Summit Fiyel Bet pastry house.', 1, TRUE),
  ('11111111-1111-4111-8111-111111111102', 'cakes', 'Cakes', 'Handcrafted Italian-inspired celebration cakes and layered chocolate desserts with balanced textures and fine cacao.', 2, TRUE),
  ('11111111-1111-4111-8111-111111111103', 'pastries', 'Pastries', 'Golden laminated morning pastries, glazed fruit tartlets, and delicate baked confections.', 3, TRUE),
  ('11111111-1111-4111-8111-111111111104', 'ice-cream', 'Ice Cream', 'Small-batch churned Italian-style gelato infused with whole vanilla bean and roasted cacao.', 4, TRUE),
  ('11111111-1111-4111-8111-111111111105', 'beverages', 'Beverages', 'Ethiopian single-origin espresso extractions, velvety macchiatos, and dessert pairings.', 5, TRUE)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.products (id, category_id, slug, name, short_description, description, base_price_etb, is_available, is_featured, allergens, serving_suggestion)
VALUES
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111101',
    'red-velvet-tiramisu',
    'Red Velvet Tiramisu',
    'Crimson cocoa sponge steeped in espresso, layered with whipped mascarpone cream and velvet crumbs.',
    'An editorial Lusso Pastry signature pairing delicate crimson red velvet sponge lightly brushed with Ethiopian espresso and silky vanilla-bean mascarpone cream, finished with fine velvet crumble.',
    750,
    TRUE,
    TRUE,
    ARRAY['Dairy', 'Eggs', 'Gluten'],
    'Serve chilled for crisp layer definition.'
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111101',
    'signature-espresso-tiramisu',
    'Signature Espresso Tiramisu',
    'Whipped mascarpone cream, Savoiardi steeped in Ethiopian single-origin espresso, and dark cocoa.',
    'Our flagship Lusso Pastry creation. Delicately aerated mascarpone sabayon layered over artisanal Savoiardi biscuits soaked in freshly pulled Ethiopian highland espresso, finished with a generous veil of sifted dark cocoa.',
    680,
    TRUE,
    TRUE,
    ARRAY['Dairy', 'Eggs', 'Gluten'],
    'Best enjoyed chilled within 24 hours of preparation.'
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    '11111111-1111-4111-8111-111111111101',
    'pistachio-mascarpone-verre',
    'Pistachio Mascarpone Coppa',
    'Roasted pistachio praline layered with mascarpone mousse, espresso biscuit, and white chocolate.',
    'Presented in a faceted glass, our pistachio interpretation marries silky roasted pistachio mascarpone with light espresso-brushed sponge, crushed roasted pistachios, and delicate white chocolate curls.',
    790,
    TRUE,
    TRUE,
    ARRAY['Dairy', 'Eggs', 'Tree Nuts', 'Gluten'],
    'Served chilled with a tasting spoon.'
  ),
  (
    '22222222-2222-4222-8222-222222222204',
    '11111111-1111-4111-8111-111111111102',
    'noir-noisette-entremet',
    'Gianduja & Dark Cacao Cake',
    '70% dark chocolate mousse, roasted hazelnut praline crunch, and mirror cocoa glaze.',
    'A handcrafted Italian-inspired chocolate-hazelnut cake built around crisp hazelnut praline crunch, moist cacao sponge, and velvety 70% dark chocolate mousse, finished in a glossy cocoa glaze with subtle gold leaf.',
    3800,
    TRUE,
    TRUE,
    ARRAY['Dairy', 'Eggs', 'Tree Nuts', 'Gluten'],
    'Allow 15 minutes at room temperature before slicing.'
  ),
  (
    '22222222-2222-4222-8222-222222222205',
    '11111111-1111-4111-8111-111111111103',
    'tarte-aux-fraises-vanille',
    'Crostata alle Fragole & Vaniglia',
    'Crisp almond shortcrust shell, Madagascar vanilla pastry cream, and glazed fresh strawberries.',
    'Baked golden each morning, our crisp almond shortcrust holds a smooth layer of real vanilla bean pastry cream crowned with hand-glazed fresh strawberries.',
    620,
    TRUE,
    TRUE,
    ARRAY['Dairy', 'Eggs', 'Tree Nuts', 'Gluten'],
    'Crafted fresh daily for optimal crust crispness.'
  ),
  (
    '22222222-2222-4222-8222-222222222206',
    '11111111-1111-4111-8111-111111111103',
    'beurre-croissant-and-pain-au-chocolat',
    'Cornetto & Chocolate Pastry',
    '27-layer laminated butter pastry baked to a crisp honeycomb crumb.',
    'Slow-fermented morning pastries laminated with cultured butter for crisp golden flakes and an airy, tender interior. Available individually or as a morning box.',
    340,
    TRUE,
    FALSE,
    ARRAY['Dairy', 'Gluten', 'Soy (in chocolate)'],
    'Warm gently at 160°C for 3 minutes if enjoyed later.'
  ),
  (
    '22222222-2222-4222-8222-222222222207',
    '11111111-1111-4111-8111-111111111104',
    'vanilla-bean-and-cacao-gelato',
    'Madagascar Vanilla & Dark Cacao Gelato',
    'Slow-churned artisanal gelato paired with a delicate caramelized almond tuile.',
    'Dense, velvety Italian-style gelato spun fresh in small batches using whole Madagascar vanilla pods and intense dark chocolate, accompanied by a crisp lacy tuile wafer.',
    480,
    TRUE,
    FALSE,
    ARRAY['Dairy', 'Tree Nuts (tuile)', 'Gluten'],
    'Available in-parlor or in insulated takeaway tubs.'
  ),
  (
    '22222222-2222-4222-8222-222222222208',
    '11111111-1111-4111-8111-111111111105',
    'single-origin-cortado-and-macaron',
    'Highland Espresso & Dark Chocolate Bite',
    'Washed Ethiopian single-origin espresso or velvety cortado served with a dark chocolate bite.',
    'Dialed in daily to pair harmoniously with our dessert menu. Floral and cocoa-toned Ethiopian highland beans extracted at 9 bars, accompanied by a dark chocolate almond confection.',
    360,
    TRUE,
    FALSE,
    ARRAY['Dairy (in Cortado)', 'Tree Nuts', 'Eggs'],
    'Choose pure double espresso or steamed-milk cortado.'
  ),
  (
    '22222222-2222-4222-8222-222222222209',
    '11111111-1111-4111-8111-111111111102',
    'royal-opera-tasting-cake',
    'Lusso Coffee & Gold Leaf Cake',
    'Layered espresso sponge, dark chocolate ganache, and coffee mascarpone cream.',
    'A refined celebration cake balancing almond sponge soaked in roasted Ethiopian espresso syrup with bittersweet chocolate ganache and silky coffee cream.',
    4200,
    FALSE,
    FALSE,
    ARRAY['Dairy', 'Eggs', 'Tree Nuts', 'Gluten'],
    'Currently sold out for today — pre-order inquiry via Contact.'
  )
ON CONFLICT (slug) DO NOTHING;

-- Variants
INSERT INTO public.product_variants (id, product_id, label, serving_note, price_etb, is_available, display_order)
VALUES
  ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201', 'Individual Portion', '1 person', 750, TRUE, 1),
  ('33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222201', 'Celebration Cake (16 cm)', 'Serves 6–8', 4100, TRUE, 2),
  ('33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222202', 'Individual Portion', '1 person', 680, TRUE, 1),
  ('33333333-3333-4333-8333-333333333304', '22222222-2222-4222-8222-222222222202', 'Atelier Box (4 Portions)', 'Serves 4', 2550, TRUE, 2),
  ('33333333-3333-4333-8333-333333333305', '22222222-2222-4222-8222-222222222202', 'Gathering Tray', 'Serves 8–10', 4900, TRUE, 3),
  ('33333333-3333-4333-8333-333333333306', '22222222-2222-4222-8222-222222222203', 'Individual Coppa', '1 person', 790, TRUE, 1),
  ('33333333-3333-4333-8333-333333333307', '22222222-2222-4222-8222-222222222203', 'Duo Gift Set', '2 glasses', 1520, TRUE, 2),
  ('33333333-3333-4333-8333-333333333308', '22222222-2222-4222-8222-222222222204', 'Petite Cake (16 cm)', '6–8 slices', 3800, TRUE, 1),
  ('33333333-3333-4333-8333-333333333309', '22222222-2222-4222-8222-222222222204', 'Grand Celebration Cake (22 cm)', '10–12 slices', 5400, TRUE, 2),
  ('33333333-3333-4333-8333-333333333310', '22222222-2222-4222-8222-222222222205', 'Individual Tartlet', '10 cm', 620, TRUE, 1),
  ('33333333-3333-4333-8333-333333333311', '22222222-2222-4222-8222-222222222205', 'Sharing Tart (20 cm)', '6–8 slices', 3400, TRUE, 2),
  ('33333333-3333-4333-8333-333333333312', '22222222-2222-4222-8222-222222222206', 'Classic Butter Cornetto', 'Single piece', 340, TRUE, 1),
  ('33333333-3333-4333-8333-333333333313', '22222222-2222-4222-8222-222222222206', 'Dark Chocolate Pastry', 'Single piece', 390, TRUE, 2),
  ('33333333-3333-4333-8333-333333333314', '22222222-2222-4222-8222-222222222206', 'Morning Pastry Box (4 pcs)', '2 Cornetti, 2 Chocolate Pastries', 1400, TRUE, 3),
  ('33333333-3333-4333-8333-333333333315', '22222222-2222-4222-8222-222222222207', 'Double Scoop Coupe', '2 flavours + tuile', 480, TRUE, 1),
  ('33333333-3333-4333-8333-333333333316', '22222222-2222-4222-8222-222222222207', 'Insulated Atelier Tub (500 ml)', 'Serves 4', 1650, TRUE, 2),
  ('33333333-3333-4333-8333-333333333317', '22222222-2222-4222-8222-222222222208', 'Double Espresso + Chocolate Bite', 'Hot', 360, TRUE, 1),
  ('33333333-3333-4333-8333-333333333318', '22222222-2222-4222-8222-222222222208', 'Velvet Cortado + Chocolate Bite', 'Hot · Milk', 420, TRUE, 2),
  ('33333333-3333-4333-8333-333333333319', '22222222-2222-4222-8222-222222222209', 'Standard Cake (18 cm)', '8–10 slices', 4200, FALSE, 1)
ON CONFLICT (id) DO NOTHING;
