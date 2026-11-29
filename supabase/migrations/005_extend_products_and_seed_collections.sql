-- =============================================================================
-- LUSSO PASTRY - EXTEND PRODUCTS FOR INGREDIENTS / NUTRITION & SEED 9+9 CATALOGUE
-- Migration 005
-- =============================================================================

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS ingredients TEXT,
  ADD COLUMN IF NOT EXISTS nutritional_info JSONB;

-- Clear unverified placeholder allergen claims on seeded items until business verification
UPDATE public.products
SET allergens = '{}',
    ingredients = NULL,
    nutritional_info = NULL
WHERE id IN (
  '22222222-2222-4222-8222-222222222201',
  '22222222-2222-4222-8222-222222222202',
  '22222222-2222-4222-8222-222222222203',
  '22222222-2222-4222-8222-222222222204',
  '22222222-2222-4222-8222-222222222205',
  '22222222-2222-4222-8222-222222222206',
  '22222222-2222-4222-8222-222222222207',
  '22222222-2222-4222-8222-222222222208',
  '22222222-2222-4222-8222-222222222209'
);

-- Align existing Classic Tiramisu & Pistachio Tiramisu naming
UPDATE public.products
SET slug = 'classic-tiramisu',
    name = 'Classic Tiramisu'
WHERE id = '22222222-2222-4222-8222-222222222202';

UPDATE public.products
SET slug = 'pistachio-tiramisu',
    name = 'Pistachio Tiramisu'
WHERE id = '22222222-2222-4222-8222-222222222203';

UPDATE public.products
SET slug = 'vanilla-gelato',
    name = 'Vanilla',
    base_price_etb = 420
WHERE id = '22222222-2222-4222-8222-222222222207';

-- Seed remaining 6 Tiramisu Collection products (total 9 in tiramisu-and-desserts)
INSERT INTO public.products (
  id, category_id, slug, name, short_description, description,
  base_price_etb, is_available, is_featured, allergens, ingredients, nutritional_info, serving_suggestion
)
VALUES
  (
    '22222222-2222-4222-8222-222222222210',
    '11111111-1111-4111-8111-111111111101',
    'oreo-tiramisu',
    'Oreo Tiramisu',
    'Mascarpone cream layered with dark cocoa biscuit crumble and espresso-brushed sponge.',
    'An Italian-inspired tiramisu layering whipped mascarpone cream over espresso-infused sponge and crushed dark cocoa sandwich cookies.',
    740, TRUE, TRUE, '{}', NULL, NULL, 'Serve chilled.'
  ),
  (
    '22222222-2222-4222-8222-222222222211',
    '11111111-1111-4111-8111-111111111101',
    'caramel-tiramisu',
    'Caramel Tiramisu',
    'Silky mascarpone cream and espresso sponge finished with amber caramel drizzle.',
    'Layered mascarpone cream and espresso-soaked sponge topped with slow-simmered amber caramel and fine cocoa.',
    760, TRUE, FALSE, '{}', NULL, NULL, 'Serve chilled.'
  ),
  (
    '22222222-2222-4222-8222-222222222212',
    '11111111-1111-4111-8111-111111111101',
    'chocolate-tiramisu',
    'Chocolate Tiramisu',
    'Dark chocolate mascarpone mousse layered over espresso sponge and dark cacao glaze.',
    'Rich dark cacao tiramisu crafted with velvety chocolate mascarpone cream, espresso-steeped biscuits, and dark chocolate curls.',
    740, TRUE, FALSE, '{}', NULL, NULL, 'Serve chilled.'
  ),
  (
    '22222222-2222-4222-8222-222222222213',
    '11111111-1111-4111-8111-111111111101',
    'strawberry-tiramisu',
    'Strawberry Tiramisu',
    'Whipped mascarpone cream layered with delicate sponge and fresh glazed strawberries.',
    'A bright seasonal tiramisu pairing silky mascarpone cream with delicately soaked sponge and fresh glazed strawberries.',
    760, TRUE, FALSE, '{}', NULL, NULL, 'Best enjoyed chilled on the day of preparation.'
  ),
  (
    '22222222-2222-4222-8222-222222222214',
    '11111111-1111-4111-8111-111111111101',
    'lotus-biscoff-tiramisu',
    'Lotus Biscoff Tiramisu',
    'Spiced caramelized biscuit spread folded into mascarpone cream with speculoos crumb.',
    'Warmly spiced caramelized Lotus Biscoff cream layered with mascarpone, espresso sponge, and crisp speculoos crumble.',
    810, TRUE, FALSE, '{}', NULL, NULL, 'Serve chilled.'
  ),
  (
    '22222222-2222-4222-8222-222222222215',
    '11111111-1111-4111-8111-111111111101',
    'coffee-hazelnut-tiramisu',
    'Coffee Hazelnut Tiramisu',
    'Ethiopian espresso mascarpone, hazelnut gianduja layer, and toasted whole hazelnuts.',
    'An homage to Italian coffee culture combining single-origin Ethiopian espresso cream, smooth chocolate-hazelnut layers, and roasted hazelnuts.',
    790, TRUE, FALSE, '{}', NULL, NULL, 'Serve chilled.'
  )
ON CONFLICT (id) DO NOTHING;

-- Seed remaining 8 Ice Cream Collection flavors (total 9 in ice-cream)
INSERT INTO public.products (
  id, category_id, slug, name, short_description, description,
  base_price_etb, is_available, is_featured, allergens, ingredients, nutritional_info, serving_suggestion
)
VALUES
  (
    '22222222-2222-4222-8222-222222222216',
    '11111111-1111-4111-8111-111111111104',
    'chocolate-gelato',
    'Chocolate',
    'Slow-churned dark cacao Italian-style gelato finished with chocolate curls.',
    'Dense, velvety dark chocolate gelato churned in small batches for deep cacao clarity.',
    440, TRUE, FALSE, '{}', NULL, NULL, 'Available by the cup or 500 ml takeaway tub.'
  ),
  (
    '22222222-2222-4222-8222-222222222217',
    '11111111-1111-4111-8111-111111111104',
    'strawberry-gelato',
    'Strawberry',
    'Fresh fruit gelato churned with ripe strawberries.',
    'Bright, smooth strawberry gelato highlighting natural ripe berry sweetness and clean cream balance.',
    440, TRUE, FALSE, '{}', NULL, NULL, 'Available by the cup or 500 ml takeaway tub.'
  ),
  (
    '22222222-2222-4222-8222-222222222218',
    '11111111-1111-4111-8111-111111111104',
    'pistachio-gelato',
    'Pistachio',
    'Creamy roasted pistachio gelato garnished with crushed toasted nuts.',
    'Traditional Italian-style roasted pistachio gelato offering silky body and nutty aroma.',
    490, TRUE, FALSE, '{}', NULL, NULL, 'Available by the cup or 500 ml takeaway tub.'
  ),
  (
    '22222222-2222-4222-8222-222222222219',
    '11111111-1111-4111-8111-111111111104',
    'salted-caramel-gelato',
    'Salted Caramel',
    'Golden caramelized cream gelato balanced with delicate sea salt.',
    'Slow-caramelized cream gelato swirled with golden caramel ribbon and gentle mineral finish.',
    460, TRUE, FALSE, '{}', NULL, NULL, 'Available by the cup or 500 ml takeaway tub.'
  ),
  (
    '22222222-2222-4222-8222-222222222220',
    '11111111-1111-4111-8111-111111111104',
    'mango-gelato',
    'Mango',
    'Vibrant tropical mango gelato churned to a silky fruit sorbetto texture.',
    'Sun-ripened mango gelato crafted for refreshing tropical brightness and smooth finish.',
    450, TRUE, FALSE, '{}', NULL, NULL, 'Available by the cup or 500 ml takeaway tub.'
  ),
  (
    '22222222-2222-4222-8222-222222222221',
    '11111111-1111-4111-8111-111111111104',
    'cookies-and-cream-gelato',
    'Cookies & Cream',
    'Sweet cream gelato folded with crisp dark cocoa biscuit pieces.',
    'Velvety sweet cream gelato generously textured with crushed dark cocoa sandwich biscuits.',
    460, TRUE, FALSE, '{}', NULL, NULL, 'Available by the cup or 500 ml takeaway tub.'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    '11111111-1111-4111-8111-111111111104',
    'coffee-gelato',
    'Coffee',
    'Ethiopian highland espresso gelato with roasted coffee aroma.',
    'Small-batch coffee gelato infused with freshly pulled Ethiopian single-origin espresso.',
    450, TRUE, FALSE, '{}', NULL, NULL, 'Available by the cup or 500 ml takeaway tub.'
  ),
  (
    '22222222-2222-4222-8222-222222222223',
    '11111111-1111-4111-8111-111111111104',
    'hazelnut-gelato',
    'Hazelnut',
    'Classic Italian nocciola gelato crafted with roasted hazelnuts.',
    'Silky roasted hazelnut gelato inspired by traditional Piedmontese gelateria craft.',
    490, TRUE, FALSE, '{}', NULL, NULL, 'Available by the cup or 500 ml takeaway tub.'
  )
ON CONFLICT (id) DO NOTHING;

-- Seed default variants for new Tiramisu & Ice Cream products
INSERT INTO public.product_variants (id, product_id, label, serving_note, price_etb, is_available, display_order)
VALUES
  ('33333333-3333-4333-8333-333333333320', '22222222-2222-4222-8222-222222222210', 'Individual Portion', '1 person', 740, TRUE, 1),
  ('33333333-3333-4333-8333-333333333321', '22222222-2222-4222-8222-222222222210', 'Atelier Box (4 Portions)', 'Serves 4', 2780, TRUE, 2),
  ('33333333-3333-4333-8333-333333333322', '22222222-2222-4222-8222-222222222211', 'Individual Portion', '1 person', 760, TRUE, 1),
  ('33333333-3333-4333-8333-333333333323', '22222222-2222-4222-8222-222222222211', 'Atelier Box (4 Portions)', 'Serves 4', 2860, TRUE, 2),
  ('33333333-3333-4333-8333-333333333324', '22222222-2222-4222-8222-222222222212', 'Individual Portion', '1 person', 740, TRUE, 1),
  ('33333333-3333-4333-8333-333333333325', '22222222-2222-4222-8222-222222222212', 'Atelier Box (4 Portions)', 'Serves 4', 2780, TRUE, 2),
  ('33333333-3333-4333-8333-333333333326', '22222222-2222-4222-8222-222222222213', 'Individual Portion', '1 person', 760, TRUE, 1),
  ('33333333-3333-4333-8333-333333333327', '22222222-2222-4222-8222-222222222213', 'Sharing Bowl (4 Portions)', 'Serves 4', 2860, TRUE, 2),
  ('33333333-3333-4333-8333-333333333328', '22222222-2222-4222-8222-222222222214', 'Individual Portion', '1 person', 810, TRUE, 1),
  ('33333333-3333-4333-8333-333333333329', '22222222-2222-4222-8222-222222222214', 'Atelier Box (4 Portions)', 'Serves 4', 3050, TRUE, 2),
  ('33333333-3333-4333-8333-333333333330', '22222222-2222-4222-8222-222222222215', 'Individual Portion', '1 person', 790, TRUE, 1),
  ('33333333-3333-4333-8333-333333333331', '22222222-2222-4222-8222-222222222215', 'Atelier Box (4 Portions)', 'Serves 4', 2980, TRUE, 2),
  ('33333333-3333-4333-8333-333333333332', '22222222-2222-4222-8222-222222222216', 'Double Scoop Coupe', 'Cup / Bowl', 440, TRUE, 1),
  ('33333333-3333-4333-8333-333333333333', '22222222-2222-4222-8222-222222222216', 'Insulated Atelier Tub (500 ml)', 'Serves 4', 1550, TRUE, 2),
  ('33333333-3333-4333-8333-333333333334', '22222222-2222-4222-8222-222222222217', 'Double Scoop Coupe', 'Cup / Bowl', 440, TRUE, 1),
  ('33333333-3333-4333-8333-333333333335', '22222222-2222-4222-8222-222222222217', 'Insulated Atelier Tub (500 ml)', 'Serves 4', 1550, TRUE, 2),
  ('33333333-3333-4333-8333-333333333336', '22222222-2222-4222-8222-222222222218', 'Double Scoop Coupe', 'Cup / Bowl', 490, TRUE, 1),
  ('33333333-3333-4333-8333-333333333337', '22222222-2222-4222-8222-222222222218', 'Insulated Atelier Tub (500 ml)', 'Serves 4', 1750, TRUE, 2),
  ('33333333-3333-4333-8333-333333333338', '22222222-2222-4222-8222-222222222219', 'Double Scoop Coupe', 'Cup / Bowl', 460, TRUE, 1),
  ('33333333-3333-4333-8333-333333333339', '22222222-2222-4222-8222-222222222219', 'Insulated Atelier Tub (500 ml)', 'Serves 4', 1620, TRUE, 2),
  ('33333333-3333-4333-8333-333333333340', '22222222-2222-4222-8222-222222222220', 'Double Scoop Coupe', 'Cup / Bowl', 450, TRUE, 1),
  ('33333333-3333-4333-8333-333333333341', '22222222-2222-4222-8222-222222222220', 'Insulated Atelier Tub (500 ml)', 'Serves 4', 1580, TRUE, 2),
  ('33333333-3333-4333-8333-333333333342', '22222222-2222-4222-8222-222222222221', 'Double Scoop Coupe', 'Cup / Bowl', 460, TRUE, 1),
  ('33333333-3333-4333-8333-333333333343', '22222222-2222-4222-8222-222222222221', 'Insulated Atelier Tub (500 ml)', 'Serves 4', 1620, TRUE, 2),
  ('33333333-3333-4333-8333-333333333344', '22222222-2222-4222-8222-222222222222', 'Double Scoop Coupe', 'Cup / Bowl', 450, TRUE, 1),
  ('33333333-3333-4333-8333-333333333345', '22222222-2222-4222-8222-222222222222', 'Insulated Atelier Tub (500 ml)', 'Serves 4', 1580, TRUE, 2),
  ('33333333-3333-4333-8333-333333333346', '22222222-2222-4222-8222-222222222223', 'Double Scoop Coupe', 'Cup / Bowl', 490, TRUE, 1),
  ('33333333-3333-4333-8333-333333333347', '22222222-2222-4222-8222-222222222223', 'Insulated Atelier Tub (500 ml)', 'Serves 4', 1750, TRUE, 2)
ON CONFLICT (id) DO NOTHING;
