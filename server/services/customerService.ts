import { getStore } from '../db/index.ts';
import {
  AppError,
  type AuthUserContext,
  CUSTOMER_MANAGE_ROLES,
  type CustomerRecord,
} from '../types/domain.ts';

function isStaffCustomerManager(user: AuthUserContext): boolean {
  return user.roles.some((r) => CUSTOMER_MANAGE_ROLES.includes(r));
}

export const customerService = {
  async createCustomer(
    input: {
      fullName: string;
      phone: string;
      email?: string | null;
      notes?: string | null;
    },
    actor?: AuthUserContext | null
  ): Promise<CustomerRecord> {
    const store = getStore();
    const created = await store.createCustomer({
      profileId: actor && !isStaffCustomerManager(actor) ? actor.id : null,
      fullName: input.fullName,
      phone: input.phone,
      email: input.email ?? null,
      notes: input.notes ?? null,
    });

    await store.logActivity({
      actorUserId: actor?.id ?? null,
      action: 'customer.created',
      entityType: 'customer',
      entityId: created.id,
      metadata: { fullName: created.fullName },
    });

    return created;
  },

  async getCustomerById(id: string, actor: AuthUserContext): Promise<CustomerRecord> {
    const customer = await getStore().getCustomerById(id);
    if (!customer) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer record not found.');
    }

    if (!isStaffCustomerManager(actor) && customer.profileId !== actor.id) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You are not authorized to access this customer record.'
      );
    }

    return customer;
  },

  async updateCustomer(
    id: string,
    updates: Partial<{
      fullName: string;
      phone: string;
      email: string | null;
      notes: string | null;
      status: 'active' | 'inactive';
      contactPreferences: {
        allowPhoneContact?: boolean;
        allowEmailContact?: boolean;
      };
    }>,
    actor: AuthUserContext
  ): Promise<CustomerRecord> {
    const store = getStore();
    const existing = await store.getCustomerById(id);
    if (!existing) {
      throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer record not found.');
    }

    if (!isStaffCustomerManager(actor) && existing.profileId !== actor.id) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You are not authorized to update this customer record.'
      );
    }

    const updated = await store.updateCustomer(id, updates, actor.id);
    return updated;
  },
};
