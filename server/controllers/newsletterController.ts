import type { Request, Response } from 'express';
import { getStore } from '../db/index.ts';
import { sendSuccess } from '../types/domain.ts';
import {
  contactInquirySchema,
  newsletterSubscribeSchema,
  newsletterUnsubscribeSchema,
} from '../validation/schemas.ts';

const DEFAULT_CONSENT_TEXT =
  'I agree to receive occasional updates, seasonal menu releases, and offers from Lusso Pastry in accordance with the Privacy Policy.';

export const newsletterController = {
  async subscribe(req: Request, res: Response): Promise<void> {
    const parsed = newsletterSubscribeSchema.parse(req.body);
    const subscriber = await getStore().subscribeNewsletter({
      email: parsed.email.trim().toLowerCase(),
      consentGiven: parsed.consentGiven,
      consentText: parsed.consentText || DEFAULT_CONSENT_TEXT,
      source: parsed.source || 'footer',
      userId: req.authUser?.id ?? null,
    });

    sendSuccess(
      res,
      {
        id: subscriber.id,
        email: subscriber.email,
        status: subscriber.status,
        subscribedAtIso: subscriber.subscribedAtIso,
        message: 'Thank you for subscribing to Lusso Pastry updates.',
      },
      201
    );
  },

  async unsubscribe(req: Request, res: Response): Promise<void> {
    const parsed = newsletterUnsubscribeSchema.parse(req.body);
    await getStore().unsubscribeNewsletter({
      email: parsed.email.trim().toLowerCase(),
      reason: parsed.reason ?? null,
    });

    sendSuccess(
      res,
      {
        unsubscribed: true,
        message:
          'If this email address was subscribed, it has been removed from promotional updates.',
      },
      200
    );
  },

  async listSubscribers(_req: Request, res: Response): Promise<void> {
    const subscribers = await getStore().listNewsletterSubscribers();
    sendSuccess(res, subscribers, 200);
  },

  async submitInquiry(req: Request, res: Response): Promise<void> {
    const parsed = contactInquirySchema.parse(req.body);
    const inquiry = await getStore().createContactInquiry({
      fullName: parsed.fullName,
      phone: parsed.phone ?? null,
      email: parsed.email ?? null,
      subject: parsed.subject,
      message: parsed.message,
      source: 'contact_page',
      userId: req.authUser?.id ?? null,
    });

    sendSuccess(
      res,
      {
        id: inquiry.id,
        createdAtIso: inquiry.createdAtIso,
        message:
          'Thank you for reaching out to Lusso Pastry. Our Summit Fiyel Bet team has received your inquiry.',
      },
      201
    );
  },

  async listInquiries(_req: Request, res: Response): Promise<void> {
    const inquiries = await getStore().listContactInquiries();
    sendSuccess(res, inquiries, 200);
  },
};
