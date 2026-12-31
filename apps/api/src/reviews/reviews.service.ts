import { Injectable } from '@nestjs/common';
import type { Prisma } from '@luxora/database';
import type { AdminReviewRow, Page, ReviewDto, ReviewEligibility, ReviewSummary } from '@luxora/shared-types';
import type { adminReviewQuery, reviewDecisionSchema, ReviewInput, reviewQuerySchema } from '@luxora/validation';
import type { z } from 'zod';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import type { AuthContext } from '../common/http.js';
import { pageArgs, toPage } from '../common/paging.js';
import { PrismaService, type Db } from '../common/prisma.service.js';
import { RedisService } from '../common/redis.service.js';
import { Storage } from '../media/storage.js';
import { NotificationService } from '../notifications/notification.service.js';

const ORDER = {
  helpful: [{ helpfulCount: 'desc' }, { createdAt: 'desc' }],
  newest: [{ createdAt: 'desc' }],
  highest: [{ rating: 'desc' }, { createdAt: 'desc' }],
  lowest: [{ rating: 'asc' }, { createdAt: 'desc' }],
} satisfies Record<string, Prisma.ReviewOrderByWithRelationInput[]>;

/** "Asha K." keeps reviews personal without publishing full names. */
export function publicName(name: string): string {
  const [first = 'Customer', ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0]!.toUpperCase()}.` : first;
}

/** Hints for the moderator. Nothing is hidden or published because of a flag. */
export function reviewFlags(text: string): string[] {
  const flags: string[] = [];
  if (/https?:\/\/|www\.|\b[\w-]+\.(?:com|in|net|org|shop|xyz)\b/i.test(text)) flags.push('link');
  if (/(?:\+?\d[\s-]?){10,}/.test(text)) flags.push('phone number');
  if (/\b(?:whatsapp|telegram|promo code|earn money|click here|dm me)\b/i.test(text)) flags.push('promotion');
  const letters = text.replace(/[^a-z]/gi, '');
  if (letters.length > 20 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.7) flags.push('shouting');
  if (/(.)\1{6,}/.test(text)) flags.push('repeated characters');
  return flags;
}

type ReviewRow = Prisma.ReviewGetPayload<{ include: { user: { select: { name: true } } } }>;
const toReview = (r: ReviewRow, voted = false): ReviewDto => ({
  id: r.id, rating: r.rating, title: r.title, body: r.body, images: r.images, author: publicName(r.user.name), isVerifiedPurchase: !!r.orderItemId,
  helpfulCount: r.helpfulCount, votedHelpful: voted, createdAt: r.createdAt.toISOString(),
});

@Injectable()
export class ReviewsService {
  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService, private readonly notifications: NotificationService, private readonly storage: Storage) {}

  private async product(slug: string) {
    const product = await this.prisma.product.findFirst({ where: { slug, status: 'ACTIVE' }, select: { id: true, name: true, ratingAvg: true, ratingCount: true } });
    if (!product) throw notFound('Product');
    return product;
  }

  async list(slug: string, q: z.infer<typeof reviewQuerySchema>, auth?: AuthContext): Promise<Page<ReviewDto> & { summary: ReviewSummary }> {
    const product = await this.product(slug);
    const where: Prisma.ReviewWhereInput = { productId: product.id, status: 'APPROVED', rating: q.rating };
    const [rows, total, groups] = await Promise.all([
      this.prisma.review.findMany({ where, include: { user: { select: { name: true } }, votes: { where: { userId: auth?.userId ?? '00000000-0000-0000-0000-000000000000' } } }, orderBy: ORDER[q.sort], ...pageArgs(q) }),
      this.prisma.review.count({ where }),
      this.prisma.review.groupBy({ by: ['rating'], where: { productId: product.id, status: 'APPROVED' }, _count: true }),
    ]);
    const distribution: ReviewSummary['distribution'] = [0, 0, 0, 0, 0];
    for (const g of groups) distribution[g.rating - 1] = g._count;
    return { ...toPage(rows.map((r) => toReview(r, r.votes.length > 0)), total, q), summary: { average: product.ratingAvg.toNumber(), count: product.ratingCount, distribution } };
  }

  /** Only someone who received the product may review it, once. */
  private async purchase(userId: string, productId: string) {
    const [existing, item] = await Promise.all([
      this.prisma.review.findUnique({ where: { userId_productId: { userId, productId } }, select: { id: true } }),
      this.prisma.orderItem.findFirst({
        where: { productId, order: { userId, status: { not: 'CANCELLED' } } },
        orderBy: { order: { deliveredAt: { sort: 'desc', nulls: 'last' } } },
        include: { order: { select: { deliveredAt: true } }, review: { select: { id: true } } },
      }),
    ]);
    return { existing, item };
  }

  async eligibility(slug: string, auth?: AuthContext): Promise<ReviewEligibility> {
    const product = await this.product(slug);
    if (!auth) return { canReview: false, reason: 'SIGN_IN' };
    const { existing, item } = await this.purchase(auth.userId, product.id);
    if (existing) return { canReview: false, reason: 'ALREADY_REVIEWED' };
    if (!item) return { canReview: false, reason: 'NOT_PURCHASED' };
    return item.order.deliveredAt ? { canReview: true, reason: null } : { canReview: false, reason: 'NOT_DELIVERED' };
  }

  async create(slug: string, input: ReviewInput, auth: AuthContext): Promise<{ status: 'PENDING' }> {
    const product = await this.product(slug);
    const { existing, item } = await this.purchase(auth.userId, product.id);
    if (existing) throw conflict('ALREADY_REVIEWED', 'You already reviewed this product');
    if (!item?.order.deliveredAt) throw forbidden('NOT_PURCHASED', 'You can review a product once it has been delivered to you');
    const uploads = `${this.storage.base}/reviews/`;
    if (input.images.some((u) => !u.startsWith(uploads) || !/^[\w-]+\.webp$/.test(u.slice(uploads.length)))) throw badRequest('IMAGES', 'Upload photos with the review form');
    await this.prisma.tx(async (tx) => {
      await tx.review.create({
        data: { ...input, productId: product.id, userId: auth.userId, orderItemId: item.review ? null : item.id, flags: reviewFlags(`${input.title} ${input.body}`) },
      });
      await this.notifications.notifyStaff(tx, 'reviews:write', { type: 'review', title: `New review of ${product.name}`, body: `${input.rating} stars: ${input.title}`, link: '/admin/reviews?status=PENDING' });
    });
    return { status: 'PENDING' };
  }

  /** Toggles one helpful vote per person. */
  async vote(id: string, auth: AuthContext): Promise<{ helpfulCount: number; votedHelpful: boolean }> {
    return this.prisma.tx(async (tx) => {
      const rows = await tx.$queryRaw<{ userId: string }[]>`SELECT "userId" FROM "Review" WHERE "id" = ${id}::uuid AND "status" = 'APPROVED' FOR UPDATE`;
      if (!rows[0]) throw notFound('Review');
      if (rows[0].userId === auth.userId) throw badRequest('OWN_REVIEW', 'You cannot vote for your own review');
      const removed = await tx.reviewVote.deleteMany({ where: { reviewId: id, userId: auth.userId } });
      if (!removed.count) await tx.reviewVote.create({ data: { reviewId: id, userId: auth.userId } });
      const helpfulCount = await tx.reviewVote.count({ where: { reviewId: id } });
      await tx.review.update({ where: { id }, data: { helpfulCount } });
      return { helpfulCount, votedHelpful: !removed.count };
    });
  }

  // ───────────── moderation

  async adminList(q: z.infer<typeof adminReviewQuery>): Promise<Page<AdminReviewRow>> {
    const where: Prisma.ReviewWhereInput = {
      status: q.status,
      ...(q.q && { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { body: { contains: q.q, mode: 'insensitive' } }, { product: { name: { contains: q.q, mode: 'insensitive' } } }] }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({ where, include: { user: { select: { name: true } }, product: { select: { id: true, name: true, slug: true } } }, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.review.count({ where }),
    ]);
    return toPage(rows.map((r) => this.toAdmin(r)), total, q);
  }

  private toAdmin(r: ReviewRow & { product: { id: string; name: string; slug: string } }): AdminReviewRow {
    const { votedHelpful: _, ...base } = toReview(r);
    return { ...base, author: r.user.name, status: r.status, flags: r.flags, isFeatured: r.isFeatured, moderationNote: r.moderationNote, product: r.product };
  }

  async moderate(id: string, input: z.infer<typeof reviewDecisionSchema>, staffId: string): Promise<AdminReviewRow> {
    const row = await this.prisma.tx(async (tx) => {
      const before = await tx.review.findUnique({ where: { id } });
      if (!before) throw notFound('Review');
      const status = input.status ?? before.status;
      if (input.isFeatured && status !== 'APPROVED') throw conflict('NOT_APPROVED', 'Approve the review before featuring it');
      const updated = await tx.review.update({
        where: { id },
        data: { status, isFeatured: status === 'APPROVED' ? (input.isFeatured ?? before.isFeatured) : false, moderationNote: input.note, moderatedById: staffId },
        include: { user: { select: { name: true } }, product: { select: { id: true, name: true, slug: true } } },
      });
      if (status !== before.status) {
        await refreshRating(tx, updated.productId);
        if (status !== 'PENDING')
          await this.notifications.notify(tx, updated.userId, {
            type: 'review',
            title: status === 'APPROVED' ? 'Your review is live' : 'Your review was not published',
            body: status === 'APPROVED' ? `Thank you for reviewing ${updated.product.name}.` : (input.note ?? 'It did not meet our review guidelines.'),
            link: `/product/${updated.product.slug}`,
          });
      }
      return updated;
    });
    await Promise.all([this.redis.bump('catalog'), this.redis.bump('content')]);
    return this.toAdmin(row);
  }
}

/** Product rating always comes from its approved reviews. */
async function refreshRating(tx: Db, productId: string): Promise<void> {
  const agg = await tx.review.aggregate({ where: { productId, status: 'APPROVED' }, _avg: { rating: true }, _count: true });
  await tx.product.update({ where: { id: productId }, data: { ratingAvg: Number((agg._avg.rating ?? 0).toFixed(2)), ratingCount: agg._count } });
}
