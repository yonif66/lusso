import { API_CONFIG, API_ENDPOINTS } from '../config/api';
import { LUSSO_BUSINESS_PROFILE } from '../config/business';
import {
  CATEGORY_IMAGE_MAP,
  PRODUCT_GALLERY_MAP,
  PRODUCT_HOVER_IMAGE_MAP,
  PRODUCT_IMAGE_MAP,
} from '../data/sampleCatalogue';
import { getStoredAccessToken } from '../state/AuthContext';
import type {
  BusinessProfile,
  CartItemData,
  Category,
  CheckoutFormData,
  ContactInquiryInput,
  ContactInquiryResponse,
  FulfillmentMethod,
  NewsletterSubscriptionInput,
  NewsletterSubscriptionResponse,
  NewsletterUnsubscribeInput,
  OrderPromotionSnapshot,
  OrderRecord,
  Product,
  PromotionValidationResult,
} from '../types/patisserie';

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
  };
}

async function apiRequest<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const token = getStoredAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string> | undefined) || {}),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_CONFIG.restApiBaseUrl}${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;

  if (!response.ok || !payload.success || payload.data === undefined) {
    const err = new Error(
      payload.error?.message || `Request failed (${response.status}).`
    ) as Error & { status?: number; code?: string };
    err.status = response.status;
    err.code = payload.error?.code;
    throw err;
  }

  return payload.data;
}

function hydrateCategoryImages(cat: Category): Category {
  return {
    ...cat,
    imageUrl: cat.imageUrl || CATEGORY_IMAGE_MAP[cat.slug] || '',
  };
}

function hydrateProductImages(product: Product): Product {
  const primaryImage = product.imageUrl || PRODUCT_IMAGE_MAP[product.slug] || '';
  const fallbackGallery = PRODUCT_GALLERY_MAP[product.slug] || (primaryImage ? [primaryImage] : []);
  const galleryImages =
    product.galleryImages && product.galleryImages.length > 0
      ? product.galleryImages
      : fallbackGallery;
  const hoverImageUrl =
    product.hoverImageUrl ||
    PRODUCT_HOVER_IMAGE_MAP[product.slug] ||
    (galleryImages.length > 1 ? galleryImages[1] : undefined);

  return {
    ...product,
    isPriceConfirmed: product.isPriceConfirmed !== false,
    imageUrl: primaryImage,
    hoverImageUrl,
    galleryImages,
  };
}

function mapApiOrderToRecord(apiOrder: Record<string, unknown>): OrderRecord {
  const rawHistory = Array.isArray(apiOrder.statusHistory)
    ? (apiOrder.statusHistory as Array<Record<string, unknown>>)
    : [];

  const subtotalEtb = Number(apiOrder.subtotalEtb ?? 0);
  const totalEtb = Number(apiOrder.totalEtb ?? subtotalEtb);

  return {
    id: typeof apiOrder.id === 'string' ? apiOrder.id : undefined,
    orderReference: String(apiOrder.orderReference || ''),
    trackingToken:
      typeof apiOrder.trackingToken === 'string' ? apiOrder.trackingToken : undefined,
    createdAtIso: String(apiOrder.createdAtIso || new Date().toISOString()),
    status: (apiOrder.status as OrderRecord['status']) || 'pending',
    paymentStatus: apiOrder.paymentStatus as OrderRecord['paymentStatus'],
    fulfillmentMethod:
      (apiOrder.fulfillmentMethod as OrderRecord['fulfillmentMethod']) || 'pickup',
    fulfillmentLabel: String(apiOrder.fulfillmentLabel || ''),
    customerName:
      typeof apiOrder.guestName === 'string'
        ? apiOrder.guestName
        : typeof apiOrder.customerName === 'string'
          ? apiOrder.customerName
          : undefined,
    deliveryAddress:
      typeof apiOrder.deliveryAddress === 'string' ? apiOrder.deliveryAddress : undefined,
    preferredTime:
      typeof apiOrder.preferredTime === 'string' ? apiOrder.preferredTime : undefined,
    customerNotes:
      typeof apiOrder.customerNotes === 'string' ? apiOrder.customerNotes : undefined,
    promotionSnapshot:
      apiOrder.promotionSnapshot && typeof apiOrder.promotionSnapshot === 'object'
        ? (apiOrder.promotionSnapshot as OrderPromotionSnapshot)
        : null,
    items: Array.isArray(apiOrder.items)
      ? (apiOrder.items as OrderRecord['items'])
      : [],
    provisionalSubtotalEtb: subtotalEtb,
    subtotalEtb,
    deliveryFeeEtb: Number(apiOrder.deliveryFeeEtb ?? 0),
    discountEtb: Number(apiOrder.discountEtb ?? 0),
    totalEtb,
    currency: 'ETB',
    deduplicated: Boolean(apiOrder.deduplicated),
    isDevelopmentPreview: false,
    statusHistory: rawHistory.map((h) => ({
      id: typeof h.id === 'string' ? h.id : undefined,
      status: ((h.toStatus || h.status) as OrderRecord['status']) || 'pending',
      label: String(h.label || h.toStatus || h.status || 'Pending'),
      timestampIso:
        typeof h.timestampIso === 'string' ? h.timestampIso : undefined,
      note: typeof h.note === 'string' ? h.note : undefined,
    })),
  };
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `lusso-ord-${crypto.randomUUID()}`;
  }
  return `lusso-ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const catalogueService = {
  async listCategories(): Promise<Category[]> {
    const categories = await apiRequest<Category[]>(API_ENDPOINTS.categories);
    return categories
      .map(hydrateCategoryImages)
      .filter((cat) => cat.isActive)
      .sort((a, b) => a.displayOrder - b.displayOrder);
  },

  async listProducts(filters?: {
    categorySlug?: string;
    searchQuery?: string;
  }): Promise<Product[]> {
    const params = new URLSearchParams();
    if (filters?.categorySlug && filters.categorySlug !== 'all') {
      params.set('category', filters.categorySlug);
    }
    if (filters?.searchQuery?.trim()) {
      params.set('q', filters.searchQuery.trim());
    }
    const query = params.toString();
    const products = await apiRequest<Product[]>(
      `${API_ENDPOINTS.products}${query ? `?${query}` : ''}`
    );
    return products.map(hydrateProductImages);
  },

  async listFeaturedProducts(): Promise<Product[]> {
    const all = await this.listProducts();
    return all.filter((item) => item.isFeatured);
  },

  async getProductBySlug(slug: string): Promise<Product | null> {
    try {
      const product = await apiRequest<Product>(
        API_ENDPOINTS.productByIdOrSlug(slug)
      );
      return hydrateProductImages(product);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 404) return null;
      throw err;
    }
  },
};

export const orderService = {
  async createOrder(
    form: CheckoutFormData,
    cartItems: CartItemData[],
    idempotencyKey: string
  ): Promise<OrderRecord> {
    if (cartItems.length === 0) {
      throw new Error('Your box is empty.');
    }

    const payload = {
      idempotencyKey,
      customerName: form.customerName.trim(),
      phoneNumber: form.phoneNumber.trim(),
      email: form.email.trim() || undefined,
      fulfillmentMethod: form.fulfillmentMethod,
      deliveryAddress:
        form.fulfillmentMethod === 'delivery' ? form.deliveryAddress.trim() : undefined,
      preferredTime: form.preferredTime.trim() || undefined,
      customerNotes: form.customerNotes.trim() || undefined,
      promotionCode: form.promotionCode?.trim() || undefined,
      items: cartItems.map((item) => ({
        productId: item.productId || item.productSlug,
        variantId: item.variantId || undefined,
        quantity: item.quantity,
      })),
    };

    const created = await apiRequest<Record<string, unknown>>(API_ENDPOINTS.orders, {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    return mapApiOrderToRecord(created);
  },

  async trackOrderByToken(tokenInput: string): Promise<OrderRecord | null> {
    const trimmed = tokenInput.trim();
    if (!trimmed) return null;

    try {
      const order = await apiRequest<Record<string, unknown>>(
        API_ENDPOINTS.trackOrder(trimmed)
      );
      return mapApiOrderToRecord(order);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 404) return null;
      throw err;
    }
  },

  async listMyOrders(): Promise<OrderRecord[]> {
    const orders = await apiRequest<Record<string, unknown>[]>(API_ENDPOINTS.myOrders);
    return orders.map(mapApiOrderToRecord);
  },

  async validatePromotion(input: {
    code: string;
    items: CartItemData[];
    fulfillmentMethod?: FulfillmentMethod;
    phoneNumber?: string;
  }): Promise<PromotionValidationResult> {
    return apiRequest<PromotionValidationResult>(API_ENDPOINTS.promotionsValidate, {
      method: 'POST',
      body: JSON.stringify({
        code: input.code.trim(),
        fulfillmentMethod: input.fulfillmentMethod || 'pickup',
        phoneNumber: input.phoneNumber?.trim() || undefined,
        items: input.items.map((item) => ({
          productId: item.productId || item.productSlug,
          variantId: item.variantId || undefined,
          quantity: item.quantity,
        })),
      }),
    });
  },
};

export const businessService = {
  async getPublicProfile(): Promise<BusinessProfile> {
    try {
      const settings = await apiRequest<Record<string, unknown>>(
        API_ENDPOINTS.businessProfile
      );
      const bp = settings.business_profile as Partial<BusinessProfile> | undefined;
      if (!bp) return LUSSO_BUSINESS_PROFILE;
      return {
        ...LUSSO_BUSINESS_PROFILE,
        brandName: bp.brandName || LUSSO_BUSINESS_PROFILE.brandName,
        tagline: bp.tagline || LUSSO_BUSINESS_PROFILE.tagline,
        branchName: bp.branchName || LUSSO_BUSINESS_PROFILE.branchName,
        addressLine: bp.addressLine || LUSSO_BUSINESS_PROFILE.addressLine,
        cityCountry: bp.cityCountry || LUSSO_BUSINESS_PROFILE.cityCountry,
        timezone: bp.timezone || LUSSO_BUSINESS_PROFILE.timezone,
      };
    } catch {
      return LUSSO_BUSINESS_PROFILE;
    }
  },
};

export const newsletterService = {
  async subscribe(
    input: NewsletterSubscriptionInput
  ): Promise<NewsletterSubscriptionResponse> {
    return apiRequest<NewsletterSubscriptionResponse>(API_ENDPOINTS.newsletterSubscribe, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async unsubscribe(
    input: NewsletterUnsubscribeInput
  ): Promise<{ unsubscribed: boolean; message: string }> {
    return apiRequest<{ unsubscribed: boolean; message: string }>(
      API_ENDPOINTS.newsletterUnsubscribe,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
  },
};

export const contactService = {
  async submitInquiry(input: ContactInquiryInput): Promise<ContactInquiryResponse> {
    return apiRequest<ContactInquiryResponse>(API_ENDPOINTS.contactInquiry, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
};
