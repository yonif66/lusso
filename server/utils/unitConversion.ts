import { AppError } from '../types/domain.ts';

export type UnitFamily = 'weight' | 'volume' | 'count' | 'custom';

interface UnitDefinition {
  canonical: string;
  family: UnitFamily;
  factorToBase: number; // grams for weight, ml for volume, 1 for count/custom
}

const UNIT_REGISTRY: Record<string, UnitDefinition> = {
  // Weight (base = g)
  g: { canonical: 'g', family: 'weight', factorToBase: 1 },
  gram: { canonical: 'g', family: 'weight', factorToBase: 1 },
  grams: { canonical: 'g', family: 'weight', factorToBase: 1 },
  kg: { canonical: 'kg', family: 'weight', factorToBase: 1000 },
  kilogram: { canonical: 'kg', family: 'weight', factorToBase: 1000 },
  kilograms: { canonical: 'kg', family: 'weight', factorToBase: 1000 },

  // Volume (base = ml)
  ml: { canonical: 'ml', family: 'volume', factorToBase: 1 },
  milliliter: { canonical: 'ml', family: 'volume', factorToBase: 1 },
  milliliters: { canonical: 'ml', family: 'volume', factorToBase: 1 },
  millilitre: { canonical: 'ml', family: 'volume', factorToBase: 1 },
  millilitres: { canonical: 'ml', family: 'volume', factorToBase: 1 },
  l: { canonical: 'L', family: 'volume', factorToBase: 1000 },
  liter: { canonical: 'L', family: 'volume', factorToBase: 1000 },
  liters: { canonical: 'L', family: 'volume', factorToBase: 1000 },
  litre: { canonical: 'L', family: 'volume', factorToBase: 1000 },
  litres: { canonical: 'L', family: 'volume', factorToBase: 1000 },

  // Discrete count units (only mutually compatible when canonical matches)
  pcs: { canonical: 'pcs', family: 'count', factorToBase: 1 },
  pc: { canonical: 'pcs', family: 'count', factorToBase: 1 },
  piece: { canonical: 'pcs', family: 'count', factorToBase: 1 },
  pieces: { canonical: 'pcs', family: 'count', factorToBase: 1 },
  unit: { canonical: 'pcs', family: 'count', factorToBase: 1 },
  units: { canonical: 'pcs', family: 'count', factorToBase: 1 },
  pack: { canonical: 'packs', family: 'custom', factorToBase: 1 },
  packs: { canonical: 'packs', family: 'custom', factorToBase: 1 },
  box: { canonical: 'boxes', family: 'custom', factorToBase: 1 },
  boxes: { canonical: 'boxes', family: 'custom', factorToBase: 1 },
  bottle: { canonical: 'bottles', family: 'custom', factorToBase: 1 },
  bottles: { canonical: 'bottles', family: 'custom', factorToBase: 1 },
  tin: { canonical: 'tins', family: 'custom', factorToBase: 1 },
  tins: { canonical: 'tins', family: 'custom', factorToBase: 1 },
};

export function normalizeUnit(unit: string): string {
  const cleaned = unit.trim();
  if (!cleaned) return '';
  const def = UNIT_REGISTRY[cleaned.toLowerCase()];
  return def ? def.canonical : cleaned.toLowerCase();
}

export function getUnitFamily(unit: string): { canonical: string; family: UnitFamily; factorToBase: number } {
  const cleaned = unit.trim();
  const def = UNIT_REGISTRY[cleaned.toLowerCase()];
  if (def) return def;
  return {
    canonical: cleaned.toLowerCase(),
    family: 'custom',
    factorToBase: 1,
  };
}

export function canConvertUnit(fromUnit: string, toUnit: string): boolean {
  const fromDef = getUnitFamily(fromUnit);
  const toDef = getUnitFamily(toUnit);
  if (fromDef.canonical === toDef.canonical) return true;
  if (fromDef.family === 'weight' && toDef.family === 'weight') return true;
  if (fromDef.family === 'volume' && toDef.family === 'volume') return true;
  return false;
}

export function convertUnitQuantity(quantity: number, fromUnit: string, toUnit: string): number {
  const fromDef = getUnitFamily(fromUnit);
  const toDef = getUnitFamily(toUnit);

  if (fromDef.canonical === toDef.canonical) {
    return quantity;
  }

  if (
    (fromDef.family === 'weight' && toDef.family === 'weight') ||
    (fromDef.family === 'volume' && toDef.family === 'volume')
  ) {
    const baseQty = quantity * fromDef.factorToBase;
    const converted = baseQty / toDef.factorToBase;
    return Math.round(converted * 1_000_000) / 1_000_000;
  }

  throw new AppError(
    400,
    'INCOMPATIBLE_UNITS',
    `Cannot convert "${fromUnit}" to "${toUnit}". Use compatible measurement units (e.g., kg/g or L/ml).`
  );
}

export function computeConvertedCost(params: {
  quantity: number;
  recipeUnit: string;
  ingredientUnit: string;
  ingredientUnitCostEtb: number | null;
}): { convertedQuantity: number; lineCostEtb: number | null } {
  const convertedQuantity = convertUnitQuantity(
    params.quantity,
    params.recipeUnit,
    params.ingredientUnit
  );
  if (params.ingredientUnitCostEtb === null || params.ingredientUnitCostEtb === undefined) {
    return { convertedQuantity, lineCostEtb: null };
  }
  const rawCost = convertedQuantity * params.ingredientUnitCostEtb;
  return {
    convertedQuantity,
    lineCostEtb: Math.round(rawCost * 100) / 100,
  };
}
