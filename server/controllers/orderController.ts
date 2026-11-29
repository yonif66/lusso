import type { Request, Response } from 'express';
import { orderService, toPublicTrackingView } from '../services/orderService.ts';
import {
  AppError,
  type FulfillmentMethod,
  type OrderPaymentStatus,
  type OrderStatus,
  sendSuccess,
} from '../types/domain.ts';
import {
  orderCreateSchema,
  orderStatusUpdateSchema,
  promotionValidateSchema,
} from '../validation/schemas.ts';

export const orderController = {
  async validatePromotion(req: Request, res: Response): Promise<void> {
    const parsed = promotionValidateSchema.parse(req.body);
    const result = await orderService.validatePromotion(parsed, req.authUser);
    sendSuccess(res, result, 200);
  },

  async createOrder(req: Request, res: Response): Promise<void> {
    const parsed = orderCreateSchema.parse(req.body);
    const result = await orderService.createOrder(parsed, req.authUser);

    sendSuccess(
      res,
      {
        id: result.order.id,
        ...toPublicTrackingView(result.order),
        deduplicated: result.deduplicated,
      },
      result.deduplicated ? 200 : 201
    );
  },

  async trackOrder(req: Request, res: Response): Promise<void> {
    const trackingToken = String(req.params.trackingToken || '').trim();
    const publicSummary = await orderService.trackOrderByToken(trackingToken);
    sendSuccess(res, publicSummary, 200);
  },

  async getOrder(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_ORDER_ID', 'Order ID is required.');
    }
    const order = await orderService.getOrderById(id, req.authUser);
    sendSuccess(res, order, 200);
  },

  async listOrders(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const status =
      typeof req.query.status === 'string' && req.query.status.trim()
        ? (req.query.status.trim() as OrderStatus)
        : undefined;
    const paymentStatus =
      typeof req.query.paymentStatus === 'string' && req.query.paymentStatus.trim()
        ? (req.query.paymentStatus.trim() as OrderPaymentStatus)
        : undefined;
    const fulfillmentMethod =
      typeof req.query.fulfillmentMethod === 'string' && req.query.fulfillmentMethod.trim()
        ? (req.query.fulfillmentMethod.trim() as FulfillmentMethod)
        : undefined;
    const customerId =
      typeof req.query.customerId === 'string' && req.query.customerId.trim()
        ? req.query.customerId.trim()
        : undefined;
    const search =
      typeof req.query.search === 'string' && req.query.search.trim()
        ? req.query.search.trim()
        : undefined;
    const dateFrom =
      typeof req.query.dateFrom === 'string' && req.query.dateFrom.trim()
        ? req.query.dateFrom.trim()
        : undefined;
    const dateTo =
      typeof req.query.dateTo === 'string' && req.query.dateTo.trim()
        ? req.query.dateTo.trim()
        : undefined;
    const dataScope =
      req.query.dataScope === 'real' || req.query.dataScope === 'demo' || req.query.dataScope === 'all'
        ? req.query.dataScope
        : undefined;
    const limit =
      typeof req.query.limit === 'string'
        ? Math.min(200, Math.max(1, Number(req.query.limit) || 50))
        : 50;
    const offset =
      typeof req.query.offset === 'string' ? Math.max(0, Number(req.query.offset) || 0) : 0;

    const allMatched = await orderService.listOrders(req.authUser, {
      status,
      paymentStatus,
      fulfillmentMethod,
      customerId,
      search,
      dateFrom,
      dateTo,
      dataScope,
      limit: 2000,
      offset: 0,
    });

    const pageItems = allMatched.slice(offset, offset + limit);
    sendSuccess(res, pageItems, 200, {
      total: allMatched.length,
      limit,
      offset,
    });
  },

  async listMyOrders(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const orders = await orderService.listOrders({
      ...req.authUser,
      // Force userId scoping even for staff when viewing personal orders
      roles: ['customer'],
    });
    sendSuccess(res, orders, 200);
  },

  async updateOrderStatus(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const orderId = String(req.params.id || '').trim();
    if (!orderId) {
      throw new AppError(400, 'INVALID_ORDER_ID', 'Order ID is required.');
    }
    const parsed = orderStatusUpdateSchema.parse(req.body);
    const updated = await orderService.updateOrderStatus({
      orderId,
      toStatus: parsed.status,
      actor: req.authUser,
      note: parsed.note ?? null,
    });
    sendSuccess(res, updated, 200);
  },
};
