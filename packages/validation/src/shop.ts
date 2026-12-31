import { MAX_QTY_PER_LINE } from '@luxora/shared-types';
import { z } from 'zod';
import { shippingAddressSchema } from './auth.js';
import { email, flag, listParam, mediaUrl, money, optionalText, pageQuery, phone, text, uuid } from './common.js';

export const SORTS = ['popular', 'newest', 'price-asc', 'price-desc', 'rating', 'discount', 'relevance'] as const;
export type ProductSort = (typeof SORTS)[number];

export const productQuerySchema = pageQuery.extend({
  pageSize: z.coerce.number().int().min(1).max(48).default(12),
  q: z.string().trim().max(120).optional(),
  category: listParam,
  brand: listParam,
  minPrice: z.coerce.number().min(0).max(10_000_000).optional(),
  maxPrice: z.coerce.number().min(0).max(10_000_000).optional(),
  rating: z.coerce.number().min(1).max(5).optional(),
  discount: z.coerce.number().int().min(1).max(90).optional(),
  inStock: flag,
  sort: z.enum(SORTS).optional(),
  ids: listParam,
});
export type ProductQuery = z.infer<typeof productQuerySchema>;

export const suggestQuerySchema = z.object({ q: z.string().trim().min(2).max(80) });

const quantity = z.coerce
  .number()
  .int('Use a whole number')
  .min(1, 'Choose at least 1')
  .max(MAX_QTY_PER_LINE, `The limit is ${MAX_QTY_PER_LINE} per item`);
export const addCartItemSchema = z.object({ variantId: uuid, quantity: quantity.default(1) });
export const updateCartItemSchema = z.object({ quantity });
export const couponCodeSchema = z.object({
  code: z.string().trim().toUpperCase().min(3, 'Enter a coupon code').max(32).regex(/^[A-Z0-9-]+$/, 'Enter a valid coupon code'),
});
export const wishlistItemSchema = z.object({ productId: uuid });

export const contactSchema = z.object({ name: text(2, 80, 'Enter your full name'), email, phone });
export const checkoutQuoteSchema = z.object({ shippingMethod: z.string().max(40).optional() });
export const checkoutSchema = z.object({
  contact: contactSchema,
  address: shippingAddressSchema,
  saveAddress: z.boolean().default(false),
  shippingMethod: z.string().min(1, 'Choose a delivery option').max(40),
  paymentMethod: z.enum(['RAZORPAY', 'COD'], 'Choose how to pay'),
  /** What the shopper saw. Only compared with the server's own total, never used as the price. */
  expectedTotal: money.optional(),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type CheckoutFormValues = z.input<typeof checkoutSchema>;

export const createPaymentSchema = z.object({ orderId: uuid });
export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string().min(6).max(64),
  razorpay_payment_id: z.string().min(6).max(64),
  razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/, 'Invalid signature'),
});

export const cancelOrderSchema = z.object({ reason: text(3, 300, 'Tell us why you are cancelling') });
export const RETURN_REASONS = ['Damaged or faulty', 'Wrong item received', 'Not as described', 'Size or fit', 'Changed my mind', 'Other'] as const;
export const returnRequestSchema = z.object({
  type: z.enum(['RETURN', 'EXCHANGE']),
  reason: z.enum(RETURN_REASONS, 'Choose a reason'),
  details: z.string().trim().max(1000).default(''),
  items: z
    .array(z.object({ orderItemId: uuid, quantity, exchangeVariantId: uuid.optional() }))
    .min(1, 'Choose at least one item')
    .max(20),
});
export type ReturnRequestInput = z.infer<typeof returnRequestSchema>;
/** `active` keeps only orders that are still moving, for the tracking page. */
export const orderListQuery = pageQuery.extend({ pageSize: z.coerce.number().int().min(1).max(50).default(10), active: flag });
export const confirmCodSchema = z.object({ token: z.string().min(1).max(400) });

export const reviewSchema = z.object({
  rating: z.coerce.number().int().min(1, 'Choose a star rating').max(5),
  title: text(3, 100, 'Add a short title'),
  body: text(20, 2000, 'Write at least 20 characters'),
  images: z.array(mediaUrl).max(4).default([]),
});
export type ReviewInput = z.infer<typeof reviewSchema>;
export const reviewQuerySchema = pageQuery.extend({
  pageSize: z.coerce.number().int().min(1).max(20).default(6),
  sort: z.enum(['helpful', 'newest', 'highest', 'lowest']).default('helpful'),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});

export const newsletterSchema = z.object({ email });
export const SUPPORT_TOPICS = ['Order or delivery', 'Return or refund', 'Product question', 'Payment', 'Account', 'Other'] as const;
export const supportTicketSchema = z.object({
  name: text(2, 80, 'Enter your name'),
  email,
  topic: z.enum(SUPPORT_TOPICS, 'Choose a topic'),
  subject: text(4, 120, 'Add a subject'),
  orderRef: optionalText(40),
  message: text(20, 4000, 'Tell us a little more, at least 20 characters'),
});
export type SupportTicketInput = z.infer<typeof supportTicketSchema>;
