import type { Order, Prisma } from '@luxora/database';
import {
  CANCELLABLE_ON_REQUEST, CUSTOMER_CANCELLABLE, RETURN_WINDOW_DAYS, type OrderDetail, type OrderItemDto, type OrderSummary, type ReturnRequestDto,
} from '@luxora/shared-types';
import { str } from '../common/money.js';
import { variantLabel } from '../products/product.mapper.js';

export const summaryInclude = { items: { orderBy: { id: 'asc' }, select: { productName: true, imageUrl: true, quantity: true } } } satisfies Prisma.OrderInclude;
type SummaryRow = Prisma.OrderGetPayload<{ include: typeof summaryInclude }>;

export const returnInclude = { items: { include: { orderItem: true, exchangeVariant: true } } } satisfies Prisma.ReturnRequestInclude;
type ReturnRow = Prisma.ReturnRequestGetPayload<{ include: typeof returnInclude }>;

export const detailInclude = {
  items: { orderBy: { id: 'asc' }, include: { returnItems: { include: { returnRequest: { select: { status: true } } } } } },
  events: { orderBy: { createdAt: 'asc' } },
  shipments: { orderBy: { createdAt: 'asc' } },
  refunds: { orderBy: { createdAt: 'asc' } },
  returnRequests: { orderBy: { createdAt: 'desc' }, include: returnInclude },
} satisfies Prisma.OrderInclude;
export type DetailRow = Prisma.OrderGetPayload<{ include: typeof detailInclude }>;

const iso = (d: Date | null) => d?.toISOString() ?? null;

/** A customer who asked to cancel and still waits for an answer: the same rule for one order and for a query. */
export const wantsToCancel = (o: Pick<Order, 'status' | 'cancelRequestedAt' | 'cancelRequestAnswer'>) => !!o.cancelRequestedAt && !o.cancelRequestAnswer && CANCELLABLE_ON_REQUEST.includes(o.status);
export const wantsToCancelWhere = { cancelRequestedAt: { not: null }, cancelRequestAnswer: null, status: { in: [...CANCELLABLE_ON_REQUEST] } } satisfies Prisma.OrderWhereInput;

export function toSummary(o: SummaryRow): OrderSummary {
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    paymentStatus: o.paymentStatus,
    paymentMethod: o.paymentMethod,
    total: str(o.total),
    itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
    previewImages: o.items.map((i) => i.imageUrl).filter((u): u is string => !!u).slice(0, 4),
    firstItemName: o.items[0]?.productName ?? '',
    createdAt: o.createdAt.toISOString(),
    estimatedTo: iso(o.estimatedTo),
  };
}

export function toReturn(r: ReturnRow): ReturnRequestDto {
  return {
    id: r.id,
    type: r.type,
    status: r.status,
    reason: r.reason,
    details: r.details,
    staffNote: r.staffNote,
    createdAt: r.createdAt.toISOString(),
    items: r.items.map((i) => ({
      orderItemId: i.orderItemId,
      name: i.orderItem.productName,
      variantLabel: i.orderItem.variantLabel,
      quantity: i.quantity,
      exchangeFor: i.exchangeVariant ? variantLabel(i.exchangeVariant) : null,
    })),
  };
}

export const returnedQuantity = (item: DetailRow['items'][number]): number =>
  item.returnItems.filter((r) => r.returnRequest.status !== 'REJECTED').reduce((s, r) => s + r.quantity, 0);

export const returnDeadline = (deliveredAt: Date | null): Date | null => (deliveredAt ? new Date(deliveredAt.getTime() + RETURN_WINDOW_DAYS * 86_400_000) : null);

/** `reviewed` holds the products this customer already reviewed. */
export function toDetail(o: DetailRow, reviewed: ReadonlySet<string>, now = new Date()): OrderDetail {
  const items = o.items.map(
    (i): OrderItemDto => ({
      id: i.id,
      productId: i.productId,
      variantId: i.variantId,
      slug: i.productSlug,
      name: i.productName,
      brand: i.brandName,
      variantLabel: i.variantLabel,
      sku: i.sku,
      image: i.imageUrl,
      unitPrice: str(i.unitPrice),
      quantity: i.quantity,
      discount: str(i.discount),
      lineTotal: str(i.lineTotal),
      isReturnable: i.isReturnable,
      returnedQuantity: returnedQuantity(i),
      canReview: !!o.deliveredAt && !!i.productId && !reviewed.has(i.productId),
    }),
  );
  const deadline = returnDeadline(o.deliveredAt);
  const open = !o.reservationExpiresAt || o.reservationExpiresAt > now;
  return {
    ...toSummary(o),
    items,
    subtotal: str(o.subtotal),
    discountTotal: str(o.discountTotal),
    couponCode: o.couponCode,
    shippingFee: str(o.shippingFee),
    taxIncluded: str(o.taxIncluded),
    refundedTotal: str(o.refundedTotal),
    customer: { name: o.customerName, email: o.customerEmail, phone: o.customerPhone },
    shippingAddress: o.shippingAddress as unknown as OrderDetail['shippingAddress'],
    shippingMethod: o.shippingMethodName,
    estimatedFrom: iso(o.estimatedFrom),
    events: o.events.filter((e) => e.isPublic).map((e) => ({ id: e.id, message: e.message, status: e.toStatus, at: e.createdAt.toISOString() })),
    shipments: o.shipments.map((s) => ({
      id: s.id, kind: s.kind, carrier: s.carrier, trackingNumber: s.trackingNumber, trackingUrl: s.trackingUrl, shippedAt: s.shippedAt.toISOString(), deliveredAt: iso(s.deliveredAt),
    })),
    refunds: o.refunds.map((r) => ({ id: r.id, amount: str(r.amount), status: r.status, reason: r.reason, createdAt: r.createdAt.toISOString(), processedAt: iso(r.processedAt) })),
    returns: o.returnRequests.map(toReturn),
    canCancel: CUSTOMER_CANCELLABLE.includes(o.status),
    canRequestCancel: CANCELLABLE_ON_REQUEST.includes(o.status) && !o.cancelRequestedAt,
    cancelRequest: o.cancelRequestedAt && { reason: o.cancelRequestReason ?? '', at: o.cancelRequestedAt.toISOString(), answer: o.cancelRequestAnswer, open: wantsToCancel(o) },
    canReturn: o.status === 'DELIVERED' && !!deadline && deadline > now && items.some((i) => i.isReturnable && i.returnedQuantity < i.quantity),
    canPay: o.paymentMethod === 'RAZORPAY' && o.status === 'PENDING' && o.paymentStatus !== 'PAID' && open,
    needsCodConfirmation: o.paymentMethod === 'COD' && o.status === 'PENDING',
    returnWindowEndsAt: iso(deadline),
    cancelReason: o.cancelReason,
  };
}
