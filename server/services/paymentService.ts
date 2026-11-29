import { getStore } from '../db/index.ts';
import type {
  CreatePaymentProviderInput,
  UpdatePaymentProviderInput,
} from '../db/types.ts';
import {
  AppError,
  type AuthUserContext,
  ELECTRONIC_PAYMENT_VERIFY_ROLES,
  PAYMENT_RECORD_ROLES,
  PAYMENT_REFUND_ROLES,
  PAYMENT_VERIFY_ROLES,
  PROVIDER_MANAGE_ROLES,
  type PaymentProviderRecord,
  type PaymentRecord,
  type PaymentRefundRecord,
  type PaymentVerificationStatus,
  STAFF_ROLES,
} from '../types/domain.ts';

function hasAnyRole(user: AuthUserContext, allowed: string[]): boolean {
  return user.roles.some((r) => allowed.includes(r));
}

export const paymentService = {
  async listProviders(includeInactive = false): Promise<PaymentProviderRecord[]> {
    return getStore().listPaymentProviders(includeInactive);
  },

  async createProvider(
    input: CreatePaymentProviderInput,
    actor: AuthUserContext
  ): Promise<PaymentProviderRecord> {
    if (!hasAnyRole(actor, PROVIDER_MANAGE_ROLES)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only Owner / Super Admin accounts may add new payment providers.'
      );
    }
    return getStore().createPaymentProvider(input, actor.id);
  },

  async updateProvider(
    id: string,
    input: UpdatePaymentProviderInput,
    actor: AuthUserContext
  ): Promise<PaymentProviderRecord> {
    if (!hasAnyRole(actor, PROVIDER_MANAGE_ROLES)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only Owner / Super Admin accounts may configure payment providers.'
      );
    }
    return getStore().updatePaymentProvider(id, input, actor.id);
  },

  async recordPayment(params: {
    orderId: string;
    providerId?: string;
    paymentMethod?: string;
    amountPaidEtb: number;
    paymentReference?: string;
    paymentDateIso?: string;
    notes?: string | null;
    autoConfirmCash?: boolean;
    actor: AuthUserContext;
  }): Promise<PaymentRecord> {
    if (!hasAnyRole(params.actor, PAYMENT_RECORD_ROLES)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only cashiers, managers, or owners may record payments.'
      );
    }

    return getStore().recordPayment({
      orderId: params.orderId,
      providerId: params.providerId,
      paymentMethod: params.paymentMethod,
      amountPaidEtb: params.amountPaidEtb,
      paymentReference: params.paymentReference,
      paymentDateIso: params.paymentDateIso,
      recordedBy: params.actor.id,
      notes: params.notes ?? null,
      autoConfirmCash: params.autoConfirmCash,
    });
  },

  async getPaymentById(id: string, actor: AuthUserContext): Promise<PaymentRecord> {
    const store = getStore();
    const payment = await store.getPaymentById(id);
    if (!payment) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment record was not found.');
    }

    const isStaff = hasAnyRole(actor, STAFF_ROLES);
    if (!isStaff) {
      const order = await store.getOrderById(payment.orderId);
      if (!order || order.userId !== actor.id) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to view this payment.');
      }
    }

    return payment;
  },

  async verifyPayment(params: {
    paymentId: string;
    verificationStatus: Exclude<PaymentVerificationStatus, 'pending'>;
    markAsFailed?: boolean;
    verificationNotes?: string | null;
    actor: AuthUserContext;
  }): Promise<PaymentRecord> {
    if (!hasAnyRole(params.actor, PAYMENT_VERIFY_ROLES)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only authorized cashiers, managers, or owners may verify payments.'
      );
    }

    const store = getStore();
    const existing = await store.getPaymentById(params.paymentId);
    if (!existing) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment record was not found.');
    }

    // Electronic payments (bank_transfer / mobile_money) require Manager/Owner unless explicitly configured for Cashier
    if (existing.paymentCategory !== 'cash') {
      const canVerifyByRole = hasAnyRole(params.actor, ELECTRONIC_PAYMENT_VERIFY_ROLES);
      if (!canVerifyByRole) {
        const settings = await store.listAllSettings();
        const paymentSettings =
          settings.find((s) => s.settingKey === 'payment_settings')?.settingValue ?? {};
        const cashierAllowed = paymentSettings.cashierCanVerifyElectronicPayments === true;
        if (!cashierAllowed) {
          throw new AppError(
            403,
            'ELECTRONIC_VERIFICATION_FORBIDDEN',
            'Cashiers cannot verify electronic bank or mobile money transfers unless explicitly permitted by the Owner.'
          );
        }
      }
    }

    return store.verifyPayment({
      paymentId: params.paymentId,
      verificationStatus: params.verificationStatus,
      markAsFailed: params.markAsFailed,
      verifiedBy: params.actor.id,
      verificationNotes: params.verificationNotes ?? null,
    });
  },

  async refundPayment(params: {
    paymentId: string;
    amountEtb: number;
    refundType: 'refund' | 'partial_refund' | 'reversal';
    reason: string;
    referenceNumber?: string | null;
    actor: AuthUserContext;
  }): Promise<{ payment: PaymentRecord; refund: PaymentRefundRecord }> {
    if (!hasAnyRole(params.actor, PAYMENT_REFUND_ROLES)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only Managers or Owner / Super Admin may process refunds or payment reversals.'
      );
    }

    return getStore().refundPayment({
      paymentId: params.paymentId,
      amountEtb: params.amountEtb,
      refundType: params.refundType,
      reason: params.reason,
      referenceNumber: params.referenceNumber ?? null,
      refundedBy: params.actor.id,
    });
  },

  async listRefunds(filter?: {
    paymentId?: string;
    orderId?: string;
    dateFrom?: string;
    dateTo?: string;
    dataScope?: 'all' | 'real' | 'demo';
  }): Promise<PaymentRefundRecord[]> {
    return getStore().listPaymentRefunds(filter);
  },
};
