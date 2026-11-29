import { getStore } from '../db/index.ts';
import type { CreateOrderInput, ListOrdersFilter } from '../db/types.ts';
import {
  AppError,
  type AuthUserContext,
  ORDER_MANAGE_ROLES,
  type OrderRecordInternal,
  type OrderStatus,
  type PublicOrderTrackingView,
  STAFF_ROLES,
} from '../types/domain.ts';

function hasAnyRole(user: AuthUserContext, allowed: string[]): boolean {
  return user.roles.some((r) => allowed.includes(r));
}

export function toPublicTrackingView(order: OrderRecordInternal): PublicOrderTrackingView {
  return {
    orderReference: order.orderReference,
    trackingToken: order.trackingToken,
    createdAtIso: order.createdAtIso,
    status: order.status,
    paymentStatus: order.paymentStatus,
    fulfillmentMethod: order.fulfillmentMethod,
    fulfillmentLabel: order.fulfillmentLabel,
    preferredTime: order.preferredTime,
    promotionSnapshot: order.promotionSnapshot ?? null,
    subtotalEtb: order.subtotalEtb,
    deliveryFeeEtb: order.deliveryFeeEtb,
    discountEtb: order.discountEtb,
    totalEtb: order.totalEtb,
    currency: order.currency,
    items: order.items,
    statusHistory: order.statusHistory,
  };
}

export const orderService = {
  async validatePromotion(
    input: {
      code: string;
      items: { productId: string; variantId?: string | null; quantity: number }[];
      fulfillmentMethod?: 'pickup' | 'delivery';
      phoneNumber?: string | null;
    },
    actor?: AuthUserContext | null
  ) {
    const store = getStore();
    let customerId: string | null = null;
    if (actor) {
      const summaries = await store.listCustomerSummaries();
      const matched = summaries.find((c) => c.profileId === actor.id);
      customerId = matched?.id ?? null;
    }
    return store.validatePromotion({
      code: input.code,
      items: input.items,
      fulfillmentMethod: input.fulfillmentMethod,
      customerId,
      phoneNumber: input.phoneNumber ?? actor?.phone ?? null,
    });
  },

  async createOrder(
    input: CreateOrderInput,
    actor?: AuthUserContext | null
  ): Promise<{ order: OrderRecordInternal; deduplicated: boolean }> {
    return getStore().createOrder({
      ...input,
      userId: actor?.id ?? null,
    });
  },

  async getOrderById(id: string, actor: AuthUserContext): Promise<OrderRecordInternal> {
    const store = getStore();
    const order = await store.getOrderById(id);
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order was not found.');
    }

    const isStaff = hasAnyRole(actor, STAFF_ROLES);
    if (!isStaff && order.userId !== actor.id) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to view this order.');
    }

    const payments = isStaff ? await store.listPayments({ orderId: order.id }) : [];
    return {
      ...order,
      payments,
    };
  },

  async trackOrderByToken(trackingToken: string): Promise<PublicOrderTrackingView> {
    if (!trackingToken || trackingToken.trim().length < 16) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order tracking record was not found.');
    }
    const order = await getStore().getOrderByTrackingToken(trackingToken);
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order tracking record was not found.');
    }
    return toPublicTrackingView(order);
  },

  async listOrders(
    actor: AuthUserContext,
    filters?: ListOrdersFilter
  ): Promise<OrderRecordInternal[]> {
    const isStaff = hasAnyRole(actor, STAFF_ROLES);
    return getStore().listOrders({
      ...filters,
      userId: isStaff ? filters?.userId : actor.id,
    });
  },

  async updateOrderStatus(params: {
    orderId: string;
    toStatus: OrderStatus;
    actor: AuthUserContext;
    note?: string | null;
  }): Promise<OrderRecordInternal> {
    if (!hasAnyRole(params.actor, ORDER_MANAGE_ROLES)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only authorized café staff may update order statuses.'
      );
    }

    const isSeniorManager = hasAnyRole(params.actor, ['owner_super_admin', 'manager']);
    if (!isSeniorManager) {
      const canKitchen =
        params.actor.roles.includes('kitchen_staff') &&
        ['preparing', 'ready'].includes(params.toStatus);
      const canCashier =
        params.actor.roles.includes('cashier') &&
        ['confirmed', 'completed', 'cancelled'].includes(params.toStatus);

      if (!canKitchen && !canCashier) {
        throw new AppError(
          403,
          'FORBIDDEN_STATUS_TRANSITION',
          `Your role cannot transition orders to "${params.toStatus}".`
        );
      }
    }

    return getStore().updateOrderStatus({
      orderId: params.orderId,
      toStatus: params.toStatus,
      changedBy: params.actor.id,
      note: params.note ?? null,
    });
  },
};
