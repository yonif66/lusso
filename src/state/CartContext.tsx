import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { PRODUCT_IMAGE_MAP } from '../data/sampleCatalogue';
import { trackAnalyticsEvent } from '../lib/analytics';
import type { CartItemData, OrderRecord, Product, ProductVariant } from '../types/patisserie';

const CART_STORAGE_KEY = 'lusso_pastry_dev_cart_v1';
const LAST_ORDER_STORAGE_KEY = 'lusso_pastry_last_preview_order_v1';

interface CartContextValue {
  items: CartItemData[];
  totalItemCount: number;
  provisionalSubtotalEtb: number;
  hasUnconfirmedPrices: boolean;
  lastCreatedOrder: OrderRecord | null;
  lastAddedNotice: string | null;
  addToCart: (product: Product, variant?: ProductVariant, quantity?: number) => void;
  updateQuantity: (cartKey: string, quantity: number) => void;
  removeItem: (cartKey: string) => void;
  clearCart: () => void;
  setLastCreatedOrder: (order: OrderRecord) => void;
  dismissNotice: () => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

function loadPersistedCart(): CartItemData[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as CartItemData[]).map((item) => ({
      ...item,
      imageUrl: PRODUCT_IMAGE_MAP[item.productSlug] || item.imageUrl,
    }));
  } catch {
    return [];
  }
}

function loadLastOrder(): OrderRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_ORDER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as OrderRecord) : null;
  } catch {
    return null;
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItemData[]>(() => loadPersistedCart());
  const [lastCreatedOrder, setLastCreatedOrderState] = useState<OrderRecord | null>(() =>
    loadLastOrder()
  );
  const [lastAddedNotice, setLastAddedNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage errors
    }
  }, [items]);

  useEffect(() => {
    if (!lastAddedNotice) return;
    const timer = window.setTimeout(() => setLastAddedNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [lastAddedNotice]);

  const addToCart = useCallback(
    (product: Product, variant?: ProductVariant, quantity = 1) => {
      if (!product.isAvailable) return;
      if (variant && !variant.isAvailable) return;

      const safeQty = Math.max(1, Math.min(50, Math.floor(quantity)));
      const resolvedVariant =
        variant ||
        product.variants.find((v) => v.isAvailable) ||
        undefined;

      const cartKey = resolvedVariant
        ? `${product.id}::${resolvedVariant.id}`
        : product.id;

      const unitPriceEtb = resolvedVariant ? resolvedVariant.priceEtb : product.priceEtb;

      setItems((prev) => {
        const existingIndex = prev.findIndex((entry) => entry.cartKey === cartKey);
        if (existingIndex >= 0) {
          const updated = [...prev];
          updated[existingIndex] = {
            ...updated[existingIndex],
            imageUrl: product.imageUrl || updated[existingIndex].imageUrl,
            quantity: Math.min(50, updated[existingIndex].quantity + safeQty),
          };
          return updated;
        }
        return [
          ...prev,
          {
            cartKey,
            productId: product.id,
            productSlug: product.slug,
            productName: product.name,
            categoryName: product.categoryName,
            imageUrl: product.imageUrl,
            variantId: resolvedVariant?.id,
            variantLabel: resolvedVariant?.label,
            unitPriceEtb,
            isPriceConfirmed: product.isPriceConfirmed !== false,
            quantity: safeQty,
          },
        ];
      });

      trackAnalyticsEvent('add_to_cart', {
        item_id: product.slug,
        item_name: product.name,
        category: product.categoryName,
        quantity: safeQty,
        currency: 'ETB',
        value: Number((unitPriceEtb * safeQty).toFixed(2)),
      });

      const variantSuffix = resolvedVariant ? ` (${resolvedVariant.label})` : '';
      setLastAddedNotice(`Added ${safeQty} × ${product.name}${variantSuffix} to your box.`);
    },
    []
  );

  const updateQuantity = useCallback((cartKey: string, quantity: number) => {
    if (quantity <= 0) {
      setItems((prev) => prev.filter((item) => item.cartKey !== cartKey));
      return;
    }
    const clamped = Math.max(1, Math.min(50, Math.floor(quantity)));
    setItems((prev) =>
      prev.map((item) => (item.cartKey === cartKey ? { ...item, quantity: clamped } : item))
    );
  }, []);

  const removeItem = useCallback((cartKey: string) => {
    setItems((prev) => prev.filter((item) => item.cartKey !== cartKey));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const setLastCreatedOrder = useCallback((order: OrderRecord) => {
    setLastCreatedOrderState(order);
    try {
      window.localStorage.setItem(LAST_ORDER_STORAGE_KEY, JSON.stringify(order));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const dismissNotice = useCallback(() => {
    setLastAddedNotice(null);
  }, []);

  const totalItemCount = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  const provisionalSubtotalEtb = useMemo(
    () => items.reduce((sum, item) => sum + item.unitPriceEtb * item.quantity, 0),
    [items]
  );

  const hasUnconfirmedPrices = useMemo(
    () => items.some((item) => item.isPriceConfirmed === false),
    [items]
  );

  const value = useMemo(
    () => ({
      items,
      totalItemCount,
      provisionalSubtotalEtb,
      hasUnconfirmedPrices,
      lastCreatedOrder,
      lastAddedNotice,
      addToCart,
      updateQuantity,
      removeItem,
      clearCart,
      setLastCreatedOrder,
      dismissNotice,
    }),
    [
      items,
      totalItemCount,
      provisionalSubtotalEtb,
      hasUnconfirmedPrices,
      lastCreatedOrder,
      lastAddedNotice,
      addToCart,
      updateQuantity,
      removeItem,
      clearCart,
      setLastCreatedOrder,
      dismissNotice,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within a CartProvider.');
  }
  return ctx;
}
