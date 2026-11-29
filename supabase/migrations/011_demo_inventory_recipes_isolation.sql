-- ============================================================================
-- Migration 011: Demo Isolation Markers on Suppliers, Ingredients, and Recipes
-- Allows non-destructive isolation and clean reset of demo inventory & recipes.
-- ============================================================================

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.ingredients
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.product_recipes
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.recipes
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_suppliers_is_demo ON public.suppliers(is_demo);
CREATE INDEX IF NOT EXISTS idx_ingredients_is_demo ON public.ingredients(is_demo);
CREATE INDEX IF NOT EXISTS idx_product_recipes_is_demo ON public.product_recipes(is_demo);
CREATE INDEX IF NOT EXISTS idx_recipes_is_demo ON public.recipes(is_demo);
