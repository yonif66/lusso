import type { Request, Response } from 'express';
import { paymentService } from '../services/paymentService.ts';
import { AppError, sendSuccess } from '../types/domain.ts';
import {
  paymentCreateSchema,
  paymentProviderCreateSchema,
  paymentProviderUpdateSchema,
  paymentRefundSchema,
  paymentVerifySchema,
} from '../validation/schemas.ts';

function parseDataScope(raw: unknown): 'all' | 'real' | 'demo' | undefined {
  if (raw === 'real' || raw === 'demo' || raw === 'all') return raw;
  return undefined;
}

export const paymentController = {
  async listPublicProviders(req: Request, res: Response): Promise<void> {
    const includeInactive = req.query.includeInactive === 'true';
    const providers = await paymentService.listProviders(includeInactive);
    sendSuccess(res, providers, 200);
  },

  async listAdminProviders(req: Request, res: Response): Promise<void> {
    const includeInactive = req.query.includeInactive !== 'false';
    const providers = await paymentService.listProviders(includeInactive);
    sendSuccess(res, providers, 200);
  },

  async createProvider(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const parsed = paymentProviderCreateSchema.parse(req.body);
    const created = await paymentService.createProvider(parsed, req.authUser);
    sendSuccess(res, created, 201);
  },

  async updateProvider(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_PROVIDER_ID', 'Payment provider ID is required.');
    }
    const parsed = paymentProviderUpdateSchema.parse(req.body);
    const updated = await paymentService.updateProvider(id, parsed, req.authUser);
    sendSuccess(res, updated, 200);
  },

  async recordPayment(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const parsed = paymentCreateSchema.parse(req.body);
    const payment = await paymentService.recordPayment({
      orderId: parsed.orderId,
      providerId: parsed.providerId,
      paymentMethod: parsed.paymentMethod,
      amountPaidEtb: parsed.amountPaidEtb,
      paymentReference: parsed.paymentReference,
      paymentDateIso: parsed.paymentDate,
      notes: parsed.notes ?? null,
      autoConfirmCash: parsed.autoConfirmCash,
      actor: req.authUser,
    });
    sendSuccess(res, payment, 201);
  },

  async getPayment(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_PAYMENT_ID', 'Payment ID is required.');
    }
    const payment = await paymentService.getPaymentById(id, req.authUser);
    sendSuccess(res, payment, 200);
  },

  async verifyPayment(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const paymentId = String(req.params.id || '').trim();
    if (!paymentId) {
      throw new AppError(400, 'INVALID_PAYMENT_ID', 'Payment ID is required.');
    }
    const parsed = paymentVerifySchema.parse(req.body);
    const verified = await paymentService.verifyPayment({
      paymentId,
      verificationStatus: parsed.verificationStatus,
      markAsFailed: parsed.markAsFailed,
      verificationNotes: parsed.verificationNotes ?? null,
      actor: req.authUser,
    });
    sendSuccess(res, verified, 200);
  },

  async refundPayment(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const paymentId = String(req.params.id || '').trim();
    if (!paymentId) {
      throw new AppError(400, 'INVALID_PAYMENT_ID', 'Payment ID is required.');
    }
    const parsed = paymentRefundSchema.parse(req.body);
    const result = await paymentService.refundPayment({
      paymentId,
      amountEtb: parsed.amountEtb,
      refundType: parsed.refundType,
      reason: parsed.reason,
      referenceNumber: parsed.referenceNumber ?? null,
      actor: req.authUser,
    });
    sendSuccess(res, result, 201);
  },

  async listRefunds(req: Request, res: Response): Promise<void> {
    const paymentId =
      typeof req.query.paymentId === 'string' && req.query.paymentId.trim()
        ? req.query.paymentId.trim()
        : undefined;
    const orderId =
      typeof req.query.orderId === 'string' && req.query.orderId.trim()
        ? req.query.orderId.trim()
        : undefined;
    const dateFrom =
      typeof req.query.dateFrom === 'string' && req.query.dateFrom.trim()
        ? req.query.dateFrom.trim()
        : undefined;
    const dateTo =
      typeof req.query.dateTo === 'string' && req.query.dateTo.trim()
        ? req.query.dateTo.trim()
        : undefined;
    const dataScope = parseDataScope(req.query.dataScope);

    const refunds = await paymentService.listRefunds({
      paymentId,
      orderId,
      dateFrom,
      dateTo,
      dataScope,
    });
    sendSuccess(res, refunds, 200);
  },
};
