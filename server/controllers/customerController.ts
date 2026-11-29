import type { Request, Response } from 'express';
import { customerService } from '../services/customerService.ts';
import { AppError, sendSuccess } from '../types/domain.ts';
import { customerCreateSchema, customerUpdateSchema } from '../validation/schemas.ts';

export const customerController = {
  async createCustomer(req: Request, res: Response): Promise<void> {
    const parsed = customerCreateSchema.parse(req.body);
    const created = await customerService.createCustomer(
      {
        fullName: parsed.fullName,
        phone: parsed.phone,
        email: parsed.email ?? null,
        notes: parsed.notes ?? null,
      },
      req.authUser
    );
    sendSuccess(res, created, 201);
  },

  async getCustomer(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_CUSTOMER_ID', 'Customer ID is required.');
    }
    const customer = await customerService.getCustomerById(id, req.authUser);
    sendSuccess(res, customer, 200);
  },

  async updateCustomer(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const id = String(req.params.id || '').trim();
    if (!id) {
      throw new AppError(400, 'INVALID_CUSTOMER_ID', 'Customer ID is required.');
    }
    const parsed = customerUpdateSchema.parse(req.body);
    const updated = await customerService.updateCustomer(id, parsed, req.authUser);
    sendSuccess(res, updated, 200);
  },
};
