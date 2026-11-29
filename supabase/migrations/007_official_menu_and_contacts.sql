-- =============================================================================
-- LUSSO PASTRY - OFFICIAL 26-ITEM MENU CATALOGUE & CONTACT UPDATE
-- Migration 007
-- =============================================================================

-- 1. Support unconfirmed pricing flag (used for Cookies & Ladyfingers until confirmed)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS is_price_confirmed BOOLEAN NOT NULL DEFAULT TRUE;

-- 2. Upsert the 5 official menu categories & archive deprecated sample categories
INSERT INTO public.categories (id, slug, name, description, display_order, is_active)
VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    'tiramisu',
    'Tiramisu',
    'Nine signature mascarpone and espresso-infused tiramisu creations crafted daily.',
    1,
    TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'cakes',
    'Cakes',
    'Handcrafted Italian-inspired cakes and layered desserts.',
    2,
    TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    'pastries',
    'Pastries',
    'Freshly baked laminated croissants, cinnamon rolls, and danishes.',
    3,
    TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111104',
    'ice-cream',
    'Ice Cream',
    'Small-batch churned Italian-style gelato in five classic flavors.',
    4,
    TRUE
  ),
  (
    '11111111-1111-4111-8111-111111111106',
    'cookies-and-ladyfingers',
    'Cookies & Ladyfingers',
    'House-baked cookies and takeaway Savoiardi ladyfingers.',
    5,
    TRUE
  )
ON CONFLICT (id) DO UPDATE SET
  slug = EXCLUDED.slug,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  display_order = EXCLUDED.display_order,
  is_active = EXCLUDED.is_active;

-- Deactivate legacy sample beverages category if present
UPDATE public.categories
SET is_active = FALSE
WHERE id = '11111111-1111-4111-8111-111111111105';

-- 3. Archive legacy sample products not belonging to the official 26-item menu
UPDATE public.products
SET is_archived = TRUE,
    is_available = FALSE,
    is_featured = FALSE
WHERE id NOT IN (
  '22222222-2222-4222-8222-222222222201',
  '22222222-2222-4222-8222-222222222202',
  '22222222-2222-4222-8222-222222222203',
  '22222222-2222-4222-8222-222222222204',
  '22222222-2222-4222-8222-222222222206',
  '22222222-2222-4222-8222-222222222207',
  '22222222-2222-4222-8222-222222222209',
  '22222222-2222-4222-8222-222222222211',
  '22222222-2222-4222-8222-222222222212',
  '22222222-2222-4222-8222-222222222213',
  '22222222-2222-4222-8222-222222222214',
  '22222222-2222-4222-8222-222222222216',
  '22222222-2222-4222-8222-222222222217',
  '22222222-2222-4222-8222-222222222218',
  '22222222-2222-4222-8222-222222222221',
  '22222222-2222-4222-8222-222222222224',
  '22222222-2222-4222-8222-222222222225',
  '22222222-2222-4222-8222-222222222226',
  '22222222-2222-4222-8222-222222222227',
  '22222222-2222-4222-8222-222222222228',
  '22222222-2222-4222-8222-222222222229',
  '22222222-2222-4222-8222-222222222230',
  '22222222-2222-4222-8222-222222222231',
  '22222222-2222-4222-8222-222222222232',
  '22222222-2222-4222-8222-222222222233',
  '22222222-2222-4222-8222-222222222234'
);

-- 4. Upsert all 26 official products with verified ETB prices
INSERT INTO public.products (
  id, category_id, slug, name, short_description, description,
  base_price_etb, is_price_confirmed, is_available, is_featured, is_archived,
  allergens, ingredients, nutritional_info, serving_suggestion
)
VALUES
  -- TIRAMISU (9)
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111101',
    'classic-tiramisu',
    'Lusso Classic Tiramisu',
    'Whipped mascarpone cream, Savoiardi steeped in Ethiopian single-origin espresso, and dark cocoa.',
    'Our signature Italian-inspired tiramisu. Lightly whipped mascarpone cream layered over Savoiardi biscuits steeped in freshly pulled Ethiopian espresso and finished with sifted dark cocoa.',
    430, TRUE, TRUE, TRUE, FALSE, '{}', NULL, NULL, 'Best enjoyed chilled.'
  ),
  (
    '22222222-2222-4222-8222-222222222212',
    '11111111-1111-4111-8111-111111111101',
    'chocolate-tiramisu',
    'Chocolate Tiramisu',
    'Dark chocolate mascarpone mousse layered with espresso-steeped sponge and cacao shavings.',
    'Velvety dark chocolate mascarpone mousse layered over espresso-brushed sponge and finished with fine chocolate shavings.',
    470, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Serve chilled.'
  ),
  (
    '22222222-2222-4222-8222-222222222224',
    '11111111-1111-4111-8111-111111111101',
    'cheesecake-tiramisu',
    'Cheesecake Tiramisu',
    'Rich cheesecake mascarpone layers balanced with espresso-soaked sponge and cocoa.',
    'An indulgent fusion pairing velvety baked-style cheesecake cream with classic mascarpone layers, espresso sponge, and dusted cocoa.',
    690, TRUE, TRUE, TRUE, FALSE, '{}', NULL, NULL, 'Serve chilled.'
  ),
  (
    '22222222-2222-4222-8222-222222222213',
    '11111111-1111-4111-8111-111111111101',
    'strawberry-tiramisu',
    'Strawberry Tiramisu',
    'Silky mascarpone cream layered with delicate sponge and fresh glazed strawberries.',
    'Delicate sponge layered with whipped mascarpone cream, ripe strawberry compote, and glazed fresh strawberries.',
    470, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Best enjoyed chilled on the day of preparation.'
  ),
  (
    '22222222-2222-4222-8222-222222222203',
    '11111111-1111-4111-8111-111111111101',
    'pistachio-tiramisu',
    'Pistachio Tiramisu',
    'Roasted pistachio mascarpone cream layered over sponge with crushed pistachios.',
    'Silky roasted pistachio mascarpone cream layered with light espresso-brushed sponge and topped with crushed toasted pistachios.',
    520, TRUE, TRUE, TRUE, FALSE, '{}', NULL, NULL, 'Serve chilled.'
  ),
  (
    '22222222-2222-4222-8222-222222222214',
    '11111111-1111-4111-8111-111111111101',
    'biscoff-tiramisu',
    'Biscoff Tiramisu',
    'Caramelized Lotus Biscoff cream folded into mascarpone with speculoos biscuit crumble.',
    'Warmly spiced caramelized Lotus Biscoff cream layered with whipped mascarpone, espresso sponge, and crisp speculoos crumble.',
    520, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Serve chilled.'
  ),
  (
    '22222222-2222-4222-8222-222222222211',
    '11111111-1111-4111-8111-111111111101',
    'brownie-caramel-tiramisu',
    'Brownie Caramel Tiramisu',
    'Fudgy chocolate brownie cubes, mascarpone cream, and golden caramel drizzle.',
    'Rich chocolate brownie base layered with aerated mascarpone cream, espresso notes, and slow-simmered golden caramel.',
    520, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Serve chilled.'
  ),
  (
    '22222222-2222-4222-8222-222222222225',
    '11111111-1111-4111-8111-111111111101',
    'passion-fruit-tiramisu',
    'Passion Fruit Tiramisu',
    'Light mascarpone mousse brightened with tangy tropical passion fruit curd.',
    'Whipped mascarpone cream balanced by vibrant passion fruit curd and delicate sponge layers.',
    470, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Serve chilled.'
  ),
  (
    '22222222-2222-4222-8222-222222222226',
    '11111111-1111-4111-8111-111111111101',
    'ube-tiramisu',
    'Ube Tiramisu',
    'Velvety purple ube mascarpone cream layered with soft sponge and delicate crumb.',
    'Creamy ube-infused mascarpone layered with tender sponge for a naturally nutty, softly sweet finish.',
    470, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Serve chilled.'
  ),

  -- CAKES (4)
  (
    '22222222-2222-4222-8222-222222222209',
    '11111111-1111-4111-8111-111111111102',
    'opera-cake',
    'Opera Cake',
    'Almond sponge layered with espresso syrup, coffee buttercream, and dark chocolate ganache.',
    'Precision-layered almond sponge steeped in Ethiopian espresso, alternating with coffee buttercream, dark chocolate ganache, and mirror glaze.',
    450, TRUE, TRUE, TRUE, FALSE, '{}', NULL, NULL, 'Allow 10 minutes at room temperature before serving.'
  ),
  (
    '22222222-2222-4222-8222-222222222204',
    '11111111-1111-4111-8111-111111111102',
    'chocolate-cake',
    'Chocolate Cake',
    'Layered dark chocolate sponge with silky chocolate ganache.',
    'Moist dark cacao sponge layered with whipped chocolate ganache and glossy dark glaze.',
    450, TRUE, TRUE, TRUE, FALSE, '{}', NULL, NULL, 'Allow 10 minutes at room temperature before serving.'
  ),
  (
    '22222222-2222-4222-8222-222222222227',
    '11111111-1111-4111-8111-111111111102',
    'cheesecake',
    'Cheesecake',
    'Smooth baked cream cheese cake over a golden buttery biscuit crust.',
    'Silky, slow-baked cheesecake crafted on a crisp golden biscuit base with a clean vanilla cream finish.',
    690, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Serve chilled.'
  ),
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111102',
    'red-velvet',
    'Red Velvet',
    'Crimson cocoa sponge layered with whipped cream cheese frosting.',
    'Tender crimson cocoa sponge balanced by smooth whipped cream cheese frosting and delicate red velvet crumbs.',
    520, TRUE, TRUE, TRUE, FALSE, '{}', NULL, NULL, 'Serve slightly chilled or at cool room temperature.'
  ),

  -- PASTRIES (5)
  (
    '22222222-2222-4222-8222-222222222206',
    '11111111-1111-4111-8111-111111111103',
    'plain-croissant',
    'Plain Croissant',
    'Flaky, golden butter-laminated pastry baked fresh daily.',
    'Slow-fermented laminated butter croissant with crisp golden layers and an airy honeycomb interior.',
    250, TRUE, TRUE, TRUE, FALSE, '{}', NULL, NULL, 'Best enjoyed fresh on the day of baking.'
  ),
  (
    '22222222-2222-4222-8222-222222222228',
    '11111111-1111-4111-8111-111111111103',
    'chocolate-croissants',
    'Chocolate Croissants',
    'Crisp butter pastry filled with rich dark chocolate batons.',
    'Laminated golden pastry wrapped around twin batons of dark chocolate for a crisp crust and molten center.',
    280, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Delicious paired with espresso.'
  ),
  (
    '22222222-2222-4222-8222-222222222229',
    '11111111-1111-4111-8111-111111111103',
    'almond-croissant',
    'Almond Croissant',
    'Butter croissant filled with roasted almond frangipane and toasted sliced almonds.',
    'Golden butter croissant generously filled with rich almond cream, topped with toasted sliced almonds and light powdered sugar.',
    280, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Enjoy slightly warm or at room temperature.'
  ),
  (
    '22222222-2222-4222-8222-222222222230',
    '11111111-1111-4111-8111-111111111103',
    'cinnamon-roll',
    'Cinnamon Roll',
    'Soft swirled brioche dough with aromatic cinnamon sugar and vanilla glaze.',
    'Tender spiral pastry swirled with cinnamon sugar and brown butter, finished with a smooth vanilla glaze.',
    250, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Best enjoyed warm.'
  ),
  (
    '22222222-2222-4222-8222-222222222231',
    '11111111-1111-4111-8111-111111111103',
    'danish',
    'Danish',
    'Crisp flaky pastry crown filled with silky vanilla custard.',
    'Flaky golden laminated Danish cradling smooth vanilla pastry cream.',
    250, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Best enjoyed fresh.'
  ),

  -- ICE CREAM (5)
  (
    '22222222-2222-4222-8222-222222222216',
    '11111111-1111-4111-8111-111111111104',
    'chocolate-gelato',
    'Chocolate',
    'Rich dark cacao Italian-style gelato churned to silky density.',
    'Small-batch dark chocolate gelato crafted for deep cacao intensity and smooth creaminess.',
    250, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Served fresh from our gelateria counter.'
  ),
  (
    '22222222-2222-4222-8222-222222222207',
    '11111111-1111-4111-8111-111111111104',
    'vanilla-gelato',
    'Vanilla',
    'Slow-churned aromatic vanilla Italian-style gelato.',
    'Velvety vanilla gelato spun in small batches with pure vanilla aroma and clean dairy richness.',
    250, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Served fresh from our gelateria counter.'
  ),
  (
    '22222222-2222-4222-8222-222222222217',
    '11111111-1111-4111-8111-111111111104',
    'strawberry-gelato',
    'Strawberry',
    'Refreshing fruit gelato churned with ripe strawberries.',
    'Bright, silky strawberry gelato highlighting natural ripe berry flavor.',
    250, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Served fresh from our gelateria counter.'
  ),
  (
    '22222222-2222-4222-8222-222222222221',
    '11111111-1111-4111-8111-111111111104',
    'oreo-gelato',
    'Oreo',
    'Sweet cream gelato folded with crushed dark cocoa Oreo cookies.',
    'Smooth cream gelato packed with crisp dark cocoa Oreo biscuit pieces.',
    250, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Served fresh from our gelateria counter.'
  ),
  (
    '22222222-2222-4222-8222-222222222218',
    '11111111-1111-4111-8111-111111111104',
    'pistachios-gelato',
    'Pistachios',
    'Traditional Italian roasted pistachio gelato with toasted pistachio nuts.',
    'Velvety roasted pistachio gelato finished with crushed pistachios.',
    250, TRUE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Served fresh from our gelateria counter.'
  ),

  -- COOKIES & LADYFINGERS (3 — Price awaiting confirmation)
  (
    '22222222-2222-4222-8222-222222222232',
    '11111111-1111-4111-8111-111111111106',
    'regular-cookies',
    'Regular Cookies',
    'Crisp golden house-baked butter cookies.',
    'Classic golden butter cookies baked fresh in small batches with tender crisp edges. Price awaiting store confirmation.',
    0, FALSE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Available for inquiry and store confirmation.'
  ),
  (
    '22222222-2222-4222-8222-222222222233',
    '11111111-1111-4111-8111-111111111106',
    'coffee-cookies',
    'Coffee Cookies',
    'Aromatic Ethiopian espresso-infused butter cookies.',
    'Crisp house-baked cookies infused with Ethiopian roast coffee notes. Price awaiting store confirmation.',
    0, FALSE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Available for inquiry and store confirmation.'
  ),
  (
    '22222222-2222-4222-8222-222222222234',
    '11111111-1111-4111-8111-111111111106',
    'ladyfingers-to-go',
    'Ladyfingers – To Go',
    'Crisp house-made Savoiardi biscuits packaged for takeaway.',
    'Light, crisp Savoiardi ladyfinger biscuits baked for home tiramisu preparation or espresso dipping. Price awaiting store confirmation.',
    0, FALSE, TRUE, FALSE, FALSE, '{}', NULL, NULL, 'Packaged to go.'
  )
ON CONFLICT (id) DO UPDATE SET
  category_id = EXCLUDED.category_id,
  slug = EXCLUDED.slug,
  name = EXCLUDED.name,
  short_description = EXCLUDED.short_description,
  description = EXCLUDED.description,
  base_price_etb = EXCLUDED.base_price_etb,
  is_price_confirmed = EXCLUDED.is_price_confirmed,
  is_available = EXCLUDED.is_available,
  is_featured = EXCLUDED.is_featured,
  is_archived = EXCLUDED.is_archived,
  serving_suggestion = EXCLUDED.serving_suggestion;

-- Remove unverified placeholder sample variants on official catalog items so exact menu prices apply cleanly
DELETE FROM public.product_variants
WHERE product_id IN (
  '22222222-2222-4222-8222-222222222201',
  '22222222-2222-4222-8222-222222222202',
  '22222222-2222-4222-8222-222222222203',
  '22222222-2222-4222-8222-222222222204',
  '22222222-2222-4222-8222-222222222206',
  '22222222-2222-4222-8222-222222222207',
  '22222222-2222-4222-8222-222222222209',
  '22222222-2222-4222-8222-222222222211',
  '22222222-2222-4222-8222-222222222212',
  '22222222-2222-4222-8222-222222222213',
  '22222222-2222-4222-8222-222222222214',
  '22222222-2222-4222-8222-222222222216',
  '22222222-2222-4222-8222-222222222217',
  '22222222-2222-4222-8222-222222222218',
  '22222222-2222-4222-8222-222222222221'
);

-- 5. Update official storefront telephone numbers while keeping other unconfirmed items configurable
UPDATE public.system_settings
SET setting_value = jsonb_set(
      setting_value,
      '{phoneLabel}',
      '"0911153845 · 0920654828"'::jsonb,
      TRUE
    )
WHERE setting_key = 'contact_info';
