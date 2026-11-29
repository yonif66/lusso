import { z } from 'zod';

const ethiopianPhoneRegex = /^(\+?251|0)?[79]\d{8}$/;

export const uuidOrIdSchema = z.string().trim().min(3).max(100);

const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128)
  .refine(
    (pw) => /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /\d/.test(pw),
    'Password must include at least one uppercase letter, one lowercase letter, and one number.'
  );

export const registerSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.').max(200),
  password: strongPasswordSchema,
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  phone: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .refine(
      (v) => !v || ethiopianPhoneRegex.test(v.replace(/[\s()-]/g, '')),
      'Enter a valid Ethiopian phone number (e.g., 0911 000 000).'
    ),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  redirectTo: z.string().trim().url().optional(),
});

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(120),
  phone: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => !v || ethiopianPhoneRegex.test(v.replace(/[\s()-]/g, '')),
      'Enter a valid Ethiopian phone number.'
    ),
});

export const customerCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .refine(
      (v) => ethiopianPhoneRegex.test(v.replace(/[\s()-]/g, '')),
      'Enter a valid Ethiopian mobile number.'
    ),
  email: z
    .string()
    .trim()
    .email('Invalid email address.')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const customerUpdateSchema = customerCreateSchema.partial().extend({
  status: z.enum(['active', 'inactive']).optional(),
  contactPreferences: z
    .object({
      allowPhoneContact: z.boolean().optional(),
      allowEmailContact: z.boolean().optional(),
    })
    .optional(),
});

export const customerAssociateSchema = z.object({
  guestCustomerId: uuidOrIdSchema,
  targetCustomerId: uuidOrIdSchema,
  verificationNote: z
    .string()
    .trim()
    .min(5, 'Provide a brief verification note explaining why this guest record belongs to the registered customer.')
    .max(300),
});

export const orderItemInputSchema = z.object({
  productId: uuidOrIdSchema,
  variantId: uuidOrIdSchema.optional().nullable(),
  quantity: z.number().int().min(1, 'Minimum quantity is 1.').max(50, 'Maximum 50 per item.'),
});

export const orderCreateSchema = z
  .object({
    idempotencyKey: z.string().trim().min(8).max(120).optional(),
    customerName: z.string().trim().min(2, 'Full name is required.').max(120),
    phoneNumber: z
      .string()
      .trim()
      .refine(
        (v) => ethiopianPhoneRegex.test(v.replace(/[\s()-]/g, '')),
        'Enter a valid Ethiopian mobile number (e.g., 0911 000 000).'
      ),
    email: z
      .string()
      .trim()
      .email('Please enter a valid email address.')
      .optional()
      .or(z.literal(''))
      .transform((v) => (v ? v : null)),
    fulfillmentMethod: z.enum(['pickup', 'delivery']),
    deliveryAddress: z.string().trim().max(300).optional().nullable(),
    preferredTime: z.string().trim().max(120).optional().nullable(),
    customerNotes: z.string().trim().max(500).optional().nullable(),
    promotionCode: z.string().trim().max(50).optional().nullable(),
    items: z.array(orderItemInputSchema).min(1, 'Order must contain at least one item.'),
    website: z.string().max(0, 'Automated submission rejected.').optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.fulfillmentMethod === 'delivery' &&
      (!data.deliveryAddress || data.deliveryAddress.trim().length < 6)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['deliveryAddress'],
        message: 'Delivery address or Addis Ababa landmark is required for delivery orders.',
      });
    }
  });

export const orderStatusUpdateSchema = z.object({
  status: z.enum(['pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled']),
  note: z.string().trim().max(300).optional().nullable(),
});

export const paymentCreateSchema = z
  .object({
    orderId: uuidOrIdSchema,
    providerId: uuidOrIdSchema.optional(),
    paymentMethod: z.string().trim().min(2).max(80).optional(),
    amountPaidEtb: z.number().positive('Payment amount must be greater than zero.'),
    paymentReference: z.string().trim().max(120).optional().default(''),
    paymentDate: z.string().datetime().optional(),
    notes: z.string().trim().max(400).optional().nullable(),
    autoConfirmCash: z.boolean().optional().default(true),
  })
  .refine(
    (data) => Boolean(data.providerId || data.paymentMethod),
    'Select a payment provider or specify a payment method.'
  );

export const paymentVerifySchema = z.object({
  verificationStatus: z.enum(['verified', 'rejected']),
  markAsFailed: z.boolean().optional().default(false),
  verificationNotes: z.string().trim().max(400).optional().nullable(),
});

export const paymentRefundSchema = z.object({
  amountEtb: z.number().positive('Refund amount must be greater than zero.'),
  refundType: z.enum(['refund', 'partial_refund', 'reversal']).default('refund'),
  reason: z.string().trim().min(3, 'Provide a refund or reversal reason.').max(400),
  referenceNumber: z.string().trim().max(120).optional().nullable(),
});

export const paymentProviderCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Provider code is required.')
    .max(50)
    .regex(/^[a-z0-9_]+$/i, 'Code may contain only letters, numbers, and underscores.'),
  name: z.string().trim().min(2, 'Provider name is required.').max(100),
  category: z.enum(['cash', 'bank_transfer', 'mobile_money']),
  isActive: z.boolean().optional().default(true),
  requiresReference: z.boolean().optional().default(true),
  requiresVerification: z.boolean().optional().default(true),
  instructions: z.string().trim().max(400).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
  displayOrder: z.number().int().min(0).optional().default(10),
  demoWeight: z.number().min(0).max(100).optional().default(10),
});

export const paymentProviderUpdateSchema = paymentProviderCreateSchema.partial();

export const expenseCreateSchema = z.object({
  expenseDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.'),
  category: z.enum([
    'ingredients',
    'packaging',
    'utilities',
    'delivery',
    'maintenance',
    'staff_allowance',
    'other',
  ]),
  description: z.string().trim().min(2, 'Expense description is required.').max(240),
  amountEtb: z.number().positive('Expense amount must be greater than zero.'),
  providerId: uuidOrIdSchema.optional(),
  paymentMethod: z.string().trim().min(2).max(80).optional(),
  referenceNumber: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
});

export const cashierSessionOpenSchema = z.object({
  businessDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.')
    .optional(),
  openingFloatEtb: z.number().min(0, 'Opening cash float cannot be negative.'),
  notes: z.string().trim().max(400).optional().nullable(),
});

export const cashMovementCreateSchema = z.object({
  sessionId: uuidOrIdSchema,
  movementType: z.enum(['other_cash_in', 'cash_drop', 'cash_withdrawal', 'petty_cash']),
  amountEtb: z.number().positive('Amount must be greater than zero.'),
  reason: z.string().trim().min(2, 'Reason is required.').max(240),
  referenceNumber: z.string().trim().max(120).optional().nullable(),
});

export const closingGenerateSchema = z.object({
  businessDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.')
    .optional(),
  sessionId: uuidOrIdSchema.optional().nullable(),
  cashierNotes: z.string().trim().max(600).optional().nullable(),
});

export const closingSubmitSchema = z.object({
  actualCountedCashEtb: z.number().min(0, 'Counted cash cannot be negative.'),
  cashierNotes: z.string().trim().max(600).optional().nullable(),
});

export const closingReviewSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'correction_requested']),
  reviewNotes: z.string().trim().max(600).optional().nullable(),
});

export const financialAdjustmentCreateSchema = z.object({
  adjustmentType: z.enum([
    'cash_correction',
    'provider_correction',
    'fee_adjustment',
    'write_off',
    'other',
  ]),
  amountEtb: z.number().refine((v) => v !== 0, 'Adjustment amount cannot be zero.'),
  reason: z.string().trim().min(3, 'Adjustment reason is required.').max(400),
});

export const demoDataGenerateSchema = z.object({
  days: z.number().int().min(30).max(120).optional().default(90),
  targetOrders: z.number().int().min(360).max(4000).optional().default(2160),
  targetCustomers: z.number().int().min(150).max(300).optional().default(210),
  forceRegenerate: z.boolean().optional().default(false),
});

// Admin Product & Category Schemas
export const productVariantWriteSchema = z.object({
  id: uuidOrIdSchema.optional(),
  label: z.string().trim().min(1, 'Variant label is required.').max(100),
  servingNote: z.string().trim().max(120).optional().nullable(),
  priceEtb: z.number().min(0, 'Price must be non-negative.'),
  isAvailable: z.boolean().default(true),
  displayOrder: z.number().int().min(0).optional(),
});

export const productCreateSchema = z.object({
  slug: z.string().trim().min(2).max(120).optional(),
  categoryId: uuidOrIdSchema,
  name: z.string().trim().min(2, 'Product name is required.').max(140),
  shortDescription: z.string().trim().max(240).default(''),
  description: z.string().trim().min(4, 'Description is required.').max(2000),
  priceEtb: z.number().min(0, 'Base price must be non-negative.'),
  isPriceConfirmed: z.boolean().optional().default(true),
  isAvailable: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  ingredients: z.string().trim().max(1500).optional().nullable(),
  nutritionalInfo: z.record(z.string(), z.string()).optional().nullable(),
  allergens: z.array(z.string().trim().min(1).max(60)).optional().default([]),
  servingSuggestion: z.string().trim().max(400).optional().nullable(),
  variants: z.array(productVariantWriteSchema).optional(),
});

export const productUpdateSchema = productCreateSchema.partial().extend({
  isArchived: z.boolean().optional(),
});

export const categoryCreateSchema = z.object({
  slug: z.string().trim().min(2).max(120).optional(),
  name: z.string().trim().min(2, 'Category name is required.').max(120),
  description: z.string().trim().max(600).default(''),
  imageUrl: z.string().trim().max(500).optional().nullable(),
  displayOrder: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const categoryUpdateSchema = categoryCreateSchema.partial();

// Staff & Permissions
export const staffRoleEnum = z.enum([
  'owner_super_admin',
  'manager',
  'cashier',
  'kitchen_staff',
  'inventory_staff',
  'customer',
]);

export const staffCreateSchema = z.object({
  email: z.string().trim().email('Valid email required.'),
  password: strongPasswordSchema,
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  phone: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => !v || ethiopianPhoneRegex.test(v.replace(/[\s()-]/g, '')),
      'Enter a valid Ethiopian phone number.'
    ),
  roles: z.array(staffRoleEnum).min(1, 'At least one role is required.'),
});

export const staffUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => !v || ethiopianPhoneRegex.test(v.replace(/[\s()-]/g, '')),
      'Enter a valid Ethiopian phone number.'
    ),
  roles: z.array(staffRoleEnum).min(1).optional(),
  isActive: z.boolean().optional(),
});

// Promotions
export const promotionCreateSchema = z.object({
  code: z.string().trim().min(3, 'Promo code must be at least 3 characters.').max(40),
  name: z.string().trim().min(2, 'Promotion name is required.').max(120),
  description: z.string().trim().max(400).optional().nullable(),
  promotionType: z
    .enum(['percentage', 'fixed_etb', 'product_specific', 'category_specific', 'promo_code'])
    .default('promo_code'),
  discountType: z.enum(['percentage', 'fixed_etb']),
  discountValue: z.number().positive('Discount value must be greater than zero.'),
  minOrderEtb: z.number().min(0).default(0),
  maxDiscountEtb: z.number().min(0).optional().nullable(),
  maxUses: z.number().int().positive().optional().nullable(),
  maxUsesPerCustomer: z.number().int().positive().optional().nullable(),
  applicableProductIds: z.array(uuidOrIdSchema).optional().default([]),
  applicableCategoryIds: z.array(uuidOrIdSchema).optional().default([]),
  startsAtIso: z.string().datetime().optional().nullable(),
  endsAtIso: z.string().datetime().optional().nullable(),
  isActive: z.boolean().default(true),
});

export const promotionUpdateSchema = promotionCreateSchema.partial();

export const promotionValidateSchema = z.object({
  code: z.string().trim().min(1, 'Enter a promotion code.').max(50),
  fulfillmentMethod: z.enum(['pickup', 'delivery']).optional().default('pickup'),
  phoneNumber: z.string().trim().max(40).optional().nullable(),
  items: z.array(orderItemInputSchema).min(1, 'Cart must contain at least one item.'),
});

// Inventory, Suppliers, Categories & Recipes
export const ingredientCategoryCreateSchema = z.object({
  name: z.string().trim().min(2, 'Category name is required.').max(100),
  description: z.string().trim().max(300).optional().nullable(),
  isActive: z.boolean().default(true),
});

export const supplierCreateSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required.').max(140),
  contactPerson: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(60).optional().nullable(),
  email: z
    .string()
    .trim()
    .email('Invalid supplier email address.')
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  address: z.string().trim().max(240).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
  isActive: z.boolean().default(true),
});

export const supplierUpdateSchema = supplierCreateSchema.partial();

export const ingredientCreateSchema = z.object({
  sku: z.string().trim().min(2, 'SKU is required.').max(60),
  name: z.string().trim().min(2, 'Ingredient name is required.').max(120),
  categoryId: uuidOrIdSchema.optional().nullable(),
  description: z.string().trim().max(400).optional().nullable(),
  unit: z.string().trim().min(1, 'Unit is required.').max(30),
  currentStock: z.number().min(0, 'Stock cannot be negative.').default(0),
  reorderLevel: z.number().min(0, 'Minimum stock level cannot be negative.').default(0),
  reorderQuantity: z.number().min(0).optional().nullable(),
  unitCostEtb: z.number().min(0).optional().nullable(),
  supplierId: uuidOrIdSchema.optional().nullable(),
  storageInfo: z.string().trim().max(160).optional().nullable(),
  expirationDate: z.string().trim().max(40).optional().nullable(),
  isActive: z.boolean().default(true),
});

export const ingredientUpdateSchema = ingredientCreateSchema.omit({ currentStock: true }).partial();

export const inventoryTransactionCreateSchema = z.object({
  ingredientId: uuidOrIdSchema,
  transactionType: z.enum([
    'purchase',
    'received',
    'usage',
    'wastage',
    'damaged',
    'expired',
    'return',
    'adjustment',
    'correction',
  ]),
  quantityDelta: z.number().refine((v) => v !== 0, 'Quantity change must be non-zero.'),
  unit: z.string().trim().min(1).max(30).optional(),
  referenceOrderId: uuidOrIdSchema.optional().nullable(),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
  idempotencyKey: z.string().trim().min(4).max(120).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
});

export const recipeUpsertSchema = z.object({
  productId: uuidOrIdSchema,
  variantId: uuidOrIdSchema.optional().nullable(),
  ingredientId: uuidOrIdSchema,
  quantityRequired: z.number().positive('Required quantity must be greater than zero.'),
});

export const recipeVersionIngredientInputSchema = z.object({
  ingredientId: uuidOrIdSchema,
  quantity: z.number().positive('Ingredient quantity must be greater than zero.'),
  unit: z.string().trim().min(1, 'Unit is required.').max(30),
  notes: z.string().trim().max(240).optional().nullable(),
});

export const detailedRecipeCreateSchema = z.object({
  name: z.string().trim().min(2, 'Recipe name is required.').max(140),
  productId: uuidOrIdSchema,
  variantId: uuidOrIdSchema.optional().nullable(),
  preparationInstructions: z.string().trim().max(4000).default(''),
  yieldQuantity: z.number().positive('Yield quantity must be greater than zero.').default(1),
  yieldUnit: z.string().trim().min(1).max(40).default('portion'),
  portionSize: z.string().trim().max(100).optional().nullable(),
  estimatedPrepMinutes: z.number().int().min(0).max(10000).optional().nullable(),
  notes: z.string().trim().max(600).optional().nullable(),
  status: z.enum(['draft', 'pending_review', 'approved', 'archived']).default('draft'),
  ingredients: z
    .array(recipeVersionIngredientInputSchema)
    .min(1, 'Add at least one ingredient to the recipe.'),
});

export const detailedRecipeMetaUpdateSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  productId: uuidOrIdSchema.optional(),
  variantId: uuidOrIdSchema.optional().nullable(),
  status: z.enum(['draft', 'pending_review', 'approved', 'archived']).optional(),
  isArchived: z.boolean().optional(),
});

export const recipeVersionCreateSchema = z.object({
  preparationInstructions: z.string().trim().max(4000).default(''),
  yieldQuantity: z.number().positive('Yield quantity must be greater than zero.').default(1),
  yieldUnit: z.string().trim().min(1).max(40).default('portion'),
  portionSize: z.string().trim().max(100).optional().nullable(),
  estimatedPrepMinutes: z.number().int().min(0).max(10000).optional().nullable(),
  notes: z.string().trim().max(600).optional().nullable(),
  status: z.enum(['draft', 'pending_review', 'approved', 'archived']).default('draft'),
  activate: z.boolean().optional().default(false),
  ingredients: z
    .array(recipeVersionIngredientInputSchema)
    .min(1, 'Add at least one ingredient to the recipe version.'),
});

export const recipeDuplicateSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  productId: uuidOrIdSchema.optional(),
  variantId: uuidOrIdSchema.optional().nullable(),
});

// Content Management & Settings
export const cmsUpdateSchema = z.object({
  contactInfo: z
    .object({
      phoneLabel: z.string().trim().min(2).max(120),
      emailLabel: z.string().trim().min(2).max(160),
      hoursSummary: z.string().trim().min(2).max(160),
      hoursWeekend: z.string().trim().min(2).max(160),
      instagramHandle: z.string().trim().min(1).max(120),
      tiktokHandle: z.string().trim().min(1).max(120),
    })
    .partial()
    .optional(),
  cmsContent: z
    .object({
      announcementEnabled: z.boolean(),
      announcementText: z.string().trim().max(240),
      aboutHeadline: z.string().trim().min(2).max(200),
      aboutIntro: z.string().trim().min(4).max(600),
      aboutStoryParagraph1: z.string().trim().min(4).max(1000),
      aboutStoryParagraph2: z.string().trim().min(4).max(1000),
    })
    .partial()
    .optional(),
  businessProfile: z
    .object({
      brandName: z.string().trim().min(2).max(120),
      tagline: z.string().trim().min(2).max(200),
      branchName: z.string().trim().min(2).max(120),
      addressLine: z.string().trim().min(2).max(200),
      cityCountry: z.string().trim().min(2).max(120),
    })
    .partial()
    .optional(),
  featuredProductIds: z.array(uuidOrIdSchema).optional(),
});

export const settingUpsertSchema = z.object({
  settingKey: z.string().trim().min(2).max(80),
  settingValue: z.record(z.string(), z.unknown()),
  isPublic: z.boolean().optional(),
  description: z.string().trim().max(240).optional().nullable(),
});

export const openingHoursDaySchema = z.object({
  day: z.enum([
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
    'sunday',
  ]),
  label: z.string().trim().min(3).max(20),
  isClosed: z.boolean(),
  openTime: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm 24-hour format.')
    .nullable(),
  closeTime: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm 24-hour format.')
    .nullable(),
});

export const openingHoursConfigSchema = z
  .object({
    isConfirmed: z.boolean(),
    timezone: z.literal('Africa/Addis_Ababa').default('Africa/Addis_Ababa'),
    note: z.string().trim().max(160).optional(),
    days: z.array(openingHoursDaySchema).length(7),
  })
  .superRefine((data, ctx) => {
    if (data.isConfirmed) {
      data.days.forEach((entry, index) => {
        if (!entry.isClosed && (!entry.openTime || !entry.closeTime)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['days', index],
            message: `${entry.label} must have both open and close times or be marked Closed before publishing.`,
          });
        }
      });
    }
  });

export const newsletterSubscribeSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Please enter your email address.')
    .email('Please enter a valid email address.')
    .max(200, 'Email address is too long.'),
  consentGiven: z
    .boolean()
    .refine((v) => v === true, 'Please confirm your consent to receive updates before subscribing.'),
  consentText: z
    .string()
    .trim()
    .min(4)
    .max(400)
    .optional(),
  source: z.string().trim().min(2).max(40).optional(),
  website: z.string().max(0, 'Automated submission rejected.').optional(),
});

export const newsletterUnsubscribeSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Please enter your email address.')
    .email('Please enter a valid email address.')
    .max(200),
  reason: z.string().trim().max(300).optional(),
  website: z.string().max(0, 'Automated submission rejected.').optional(),
});

export const contactInquirySchema = z.object({
  fullName: z.string().trim().min(2, 'Please enter your name.').max(120),
  phone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => !v || ethiopianPhoneRegex.test(v.replace(/[\s()-]/g, '')),
      'Enter a valid Ethiopian phone number (e.g., 0911 000 000).'
    ),
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address.')
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((v) => (v ? v : null)),
  subject: z.string().trim().min(2, 'Please add a short subject.').max(140),
  message: z.string().trim().min(10, 'Please enter at least 10 characters in your message.').max(2000),
  website: z.string().max(0, 'Automated submission rejected.').optional(),
}).refine((data) => Boolean(data.phone || data.email), {
  message: 'Please provide either a phone number or an email address so our team can respond.',
  path: ['phone'],
});

export const legalSettingsSchema = z.object({
  legalEntityName: z.string().trim().min(2).max(160),
  registeredAddress: z.string().trim().min(2).max(240),
  privacyContactEmail: z.string().trim().min(3).max(160),
  privacyReviewStatus: z.enum(['requires_legal_review', 'confirmed']),
  orderDataRetentionNote: z.string().trim().min(4).max(300),
  inquiryRetentionNote: z.string().trim().min(4).max(300),
  cancellationAndRefundNotice: z.string().trim().min(4).max(500),
  deliveryCoordinationNotice: z.string().trim().min(4).max(500),
});

