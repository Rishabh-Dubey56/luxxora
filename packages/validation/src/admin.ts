import { ORDER_STATUSES, ROLES } from '@luxora/shared-types';
import { z } from 'zod';
import {
  flag, href, mediaUrl, money, nullableText, optionalDate, optionalInt, optionalMoney, pageQuery, patchOf, positiveMoney, slug, text, uuid,
} from './common.js';

const search = { q: z.string().trim().max(120).optional() };

export const adminProductQuery = pageQuery.extend({
  ...search,
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).optional(),
  categoryId: uuid.optional(),
  brandId: uuid.optional(),
});

const hex = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour such as #8B5CF6');
export const variantSchema = z
  .object({
    id: uuid.optional(),
    sku: z.string().trim().toUpperCase().min(3, 'Enter a SKU').max(64).regex(/^[A-Z0-9][A-Z0-9-]*$/, 'Use letters, numbers and hyphens'),
    color: nullableText(40),
    colorHex: z.preprocess((v) => (v === '' ? null : v), hex.nullish()),
    size: nullableText(40),
    attributes: z.record(z.string().max(40), z.string().max(80)).default({}),
    price: positiveMoney,
    compareAtPrice: optionalMoney,
    salePrice: optionalMoney,
    saleStartsAt: optionalDate,
    saleEndsAt: optionalDate,
    isActive: z.boolean().default(true),
    /** Only used when the variant is created; later changes go through inventory adjustments. */
    initialStock: z.coerce.number().int().min(0).max(1_000_000).default(0),
    lowStockThreshold: z.coerce.number().int().min(0).max(100_000).default(5),
  })
  .superRefine((v, ctx) => {
    const price = Number(v.price);
    if (v.compareAtPrice && Number(v.compareAtPrice) < price)
      ctx.addIssue({ code: 'custom', path: ['compareAtPrice'], message: 'The original price must not be below the price' });
    if (v.salePrice && Number(v.salePrice) >= price)
      ctx.addIssue({ code: 'custom', path: ['salePrice'], message: 'The offer price must be below the price' });
    if (v.salePrice && !v.saleEndsAt)
      ctx.addIssue({ code: 'custom', path: ['saleEndsAt'], message: 'Set when the offer ends' });
    if (v.saleStartsAt && v.saleEndsAt && v.saleStartsAt >= v.saleEndsAt)
      ctx.addIssue({ code: 'custom', path: ['saleEndsAt'], message: 'The offer must end after it starts' });
  });

export const productSchema = z
  .object({
    name: text(3, 140, 'Enter a product name'),
    slug,
    tagline: z.string().trim().max(160).default(''),
    description: text(20, 8000, 'Write at least 20 characters'),
    brandId: uuid,
    categoryId: uuid,
    status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).default('DRAFT'),
    specs: z.array(z.object({ group: text(1, 40), label: text(1, 60), value: text(1, 200) })).max(60).default([]),
    highlights: z.array(text(1, 140)).max(10).default([]),
    tags: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20).default([]),
    modelUrl: z.preprocess((v) => (v === '' ? null : v), mediaUrl.nullish()),
    taxRate: z.coerce.number().min(0).max(28).default(18),
    hsnCode: nullableText(12),
    isFeatured: z.boolean().default(false),
    isReturnable: z.boolean().default(true),
    seoTitle: nullableText(70),
    seoDescription: nullableText(170),
    images: z
      .array(z.object({ url: mediaUrl, alt: z.string().trim().max(160).default(''), isCutout: z.boolean().default(false), variantSku: nullableText(64) }))
      .max(24)
      .default([]),
    variants: z.array(variantSchema).min(1, 'Add at least one variant').max(60),
  })
  .superRefine((v, ctx) => {
    const seenSku = new Set<string>();
    const seenOptions = new Set<string>();
    v.variants.forEach((x, i) => {
      if (seenSku.has(x.sku)) ctx.addIssue({ code: 'custom', path: ['variants', i, 'sku'], message: 'This SKU is used twice' });
      seenSku.add(x.sku);
      const key = JSON.stringify([x.color ?? '', x.size ?? '', x.attributes]);
      if (seenOptions.has(key)) ctx.addIssue({ code: 'custom', path: ['variants', i, 'color'], message: 'Another variant has the same options' });
      seenOptions.add(key);
    });
  });
export type ProductInput = z.infer<typeof productSchema>;
export type ProductFormValues = z.input<typeof productSchema>;
/** PATCH accepts any subset of top-level fields; variants and images are replaced as a set when sent. */
export const productPatchSchema = patchOf(productSchema);
export type ProductPatch = z.infer<typeof productPatchSchema>;

export const categorySchema = z.object({
  name: text(2, 60, 'Enter a category name'),
  slug,
  description: z.string().trim().max(400).default(''),
  parentId: z.preprocess((v) => (v === '' ? null : v), uuid.nullish()),
  imageUrl: z.preprocess((v) => (v === '' ? null : v), mediaUrl.nullish()),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
  seoTitle: nullableText(70),
  seoDescription: nullableText(170),
});
export type CategoryInput = z.infer<typeof categorySchema>;
export const categoryPatchSchema = patchOf(categorySchema);

export const brandSchema = z.object({
  name: text(2, 60, 'Enter a brand name'),
  slug,
  description: z.string().trim().max(400).default(''),
  logoUrl: z.preprocess((v) => (v === '' ? null : v), mediaUrl.nullish()),
  isActive: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(0),
});
export type BrandInput = z.infer<typeof brandSchema>;
export const brandPatchSchema = patchOf(brandSchema);

export const adminOrderQuery = pageQuery.extend({
  ...search,
  /** CANCEL_REQUESTED is not a step of an order. It finds the ones whose customer waits for an answer. */
  status: z.enum([...ORDER_STATUSES, 'CANCEL_REQUESTED']).optional(),
  paymentMethod: z.enum(['RAZORPAY', 'COD']).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export const orderStatusSchema = z
  .object({
    status: z.enum(ORDER_STATUSES),
    note: z.string().trim().max(500).optional(),
    carrier: z.string().trim().max(60).optional(),
    trackingNumber: z.string().trim().max(80).optional(),
    trackingUrl: z.preprocess((v) => (v === '' ? undefined : v), z.url({ protocol: /^https$/, error: 'Use an https:// link' }).max(300).optional()),
    codCollected: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.status !== 'SHIPPED') return;
    if (!v.carrier) ctx.addIssue({ code: 'custom', path: ['carrier'], message: 'Enter the carrier' });
    if (!v.trackingNumber) ctx.addIssue({ code: 'custom', path: ['trackingNumber'], message: 'Enter the tracking number' });
  });
export type OrderStatusInput = z.infer<typeof orderStatusSchema>;
export const orderNoteSchema = z.object({ note: text(1, 500, 'Write a note') });
export const cancelAnswerSchema = z.object({ answer: text(3, 300, 'Tell the customer why') });
export const refundSchema = z.object({ amount: positiveMoney, reason: text(3, 200, 'Give a reason') });
export const returnDecisionSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'RECEIVED', 'COMPLETED']),
  note: z.string().trim().max(500).optional(),
  restock: z.boolean().default(true),
  carrier: z.string().trim().max(60).optional(),
  trackingNumber: z.string().trim().max(80).optional(),
});
export type ReturnDecisionInput = z.infer<typeof returnDecisionSchema>;
export const adminReturnQuery = pageQuery.extend({ status: z.enum(['REQUESTED', 'APPROVED', 'REJECTED', 'RECEIVED', 'COMPLETED']).optional() });

export const inventoryQuery = pageQuery.extend({ ...search, state: z.enum(['LOW', 'OUT']).optional() });
export const stockAdjustSchema = z
  .object({
    /** Signed change: +20 for a delivery, -1 for a breakage. */
    delta: z.coerce.number().int('Use a whole number').min(-100_000).max(100_000),
    reason: text(3, 200, 'Give a reason'),
    lowStockThreshold: z.coerce.number().int().min(0).max(100_000).optional(),
  })
  .refine((v) => v.delta !== 0 || v.lowStockThreshold !== undefined, { path: ['delta'], message: 'Enter a change other than zero' });
export const movementQuery = pageQuery.extend({ variantId: uuid.optional() });

export const customerQuery = pageQuery.extend({ ...search, status: z.enum(['ACTIVE', 'SUSPENDED']).optional() });
export const suspendSchema = z.object({ reason: text(3, 300, 'Give a reason') });
export const staffRolesSchema = z.object({ roles: z.array(z.enum(ROLES)).max(7) });
export const staffInviteSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')), roles: z.array(z.enum(ROLES)).min(1, 'Choose a role') });

export const couponSchema = z
  .object({
    code: z.string().trim().toUpperCase().min(3, 'Enter a code').max(32).regex(/^[A-Z0-9-]+$/, 'Use letters, numbers and hyphens'),
    description: z.string().trim().max(200).default(''),
    type: z.enum(['PERCENT', 'FIXED']),
    value: positiveMoney,
    minOrderAmount: optionalMoney,
    maxDiscount: optionalMoney,
    startsAt: optionalDate,
    expiresAt: optionalDate,
    usageLimit: optionalInt(1, 10_000_000),
    perUserLimit: optionalInt(1, 1000),
    isActive: z.boolean().default(true),
    productIds: z.array(uuid).max(500).default([]),
    categoryIds: z.array(uuid).max(100).default([]),
  })
  .superRefine((v, ctx) => {
    if (v.type === 'PERCENT' && Number(v.value) > 90)
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'A percentage discount can be at most 90' });
    // Keeps every order payable: a fixed discount can never cover the whole cart.
    if (v.type === 'FIXED' && Number(v.minOrderAmount ?? 0) < Number(v.value) + 1)
      ctx.addIssue({ code: 'custom', path: ['minOrderAmount'], message: 'Set a minimum order above the discount' });
    if (v.startsAt && v.expiresAt && v.startsAt >= v.expiresAt)
      ctx.addIssue({ code: 'custom', path: ['expiresAt'], message: 'The coupon must expire after it starts' });
  });
export type CouponInput = z.infer<typeof couponSchema>;

export const bannerSchema = z.object({
  placement: z.enum(['HERO', 'PROMO']),
  eyebrow: z.string().trim().max(60).default(''),
  title: text(2, 80, 'Enter a headline'),
  subtitle: z.string().trim().max(240).default(''),
  ctaLabel: text(1, 30, 'Enter the button text').default('Shop Now'),
  ctaHref: href.default('/shop'),
  secondaryLabel: nullableText(30),
  secondaryHref: z.preprocess((v) => (v === '' ? null : v), href.nullish()),
  imageUrl: z.preprocess((v) => (v === '' ? null : v), mediaUrl.nullish()),
  productId: z.preprocess((v) => (v === '' ? null : v), uuid.nullish()),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  startsAt: optionalDate,
  endsAt: optionalDate,
});
export type BannerInput = z.infer<typeof bannerSchema>;

export const homeSectionSchema = z.object({
  title: text(2, 80, 'Enter a title'),
  subtitle: z.string().trim().max(200).default(''),
  isActive: z.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(1000),
  config: z.object({ productIds: z.array(uuid).max(24).optional(), limit: z.coerce.number().int().min(1).max(24).optional() }).default({}),
});
export type HomeSectionInput = z.infer<typeof homeSectionSchema>;

export const shippingMethodSchema = z
  .object({
    code: z.string().trim().toLowerCase().min(2).max(40).regex(/^[a-z0-9-]+$/, 'Use lowercase letters, numbers and hyphens'),
    name: text(2, 60, 'Enter a name'),
    description: z.string().trim().max(160).default(''),
    price: money,
    freeAbove: optionalMoney,
    minDays: z.coerce.number().int().min(0).max(60),
    maxDays: z.coerce.number().int().min(0).max(90),
    isActive: z.boolean().default(true),
    sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  })
  .refine((v) => v.maxDays >= v.minDays, { path: ['maxDays'], message: 'Must not be below the minimum' });

export const adminReviewQuery = pageQuery.extend({ ...search, status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional() });
export const reviewDecisionSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']).optional(),
  isFeatured: z.boolean().optional(),
  note: z.string().trim().max(300).optional(),
});
export const ticketQuery = pageQuery.extend({ ...search, status: z.enum(['OPEN', 'ANSWERED', 'RESOLVED']).optional() });
export const ticketReplySchema = z.object({ body: text(2, 4000, 'Write a reply'), resolve: z.boolean().default(false) });
export const auditQuery = pageQuery.extend({ ...search, entityType: z.string().max(40).optional() });
export const subscriberQuery = pageQuery.extend({ ...search, status: z.enum(['PENDING', 'SUBSCRIBED', 'UNSUBSCRIBED']).optional() });
export const dashboardQuery = z.object({ days: z.coerce.number().int().min(7).max(365).default(30) });
export const activeFlagQuery = z.object({ includeInactive: flag });
