import { Body, Controller, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { adminReviewQuery, reviewDecisionSchema, reviewQuerySchema, reviewSchema, type ReviewInput } from '@luxora/validation';
import type { z } from 'zod';
import { AuditService } from '../common/audit.service.js';
import { Auth, MaybeAuth, OptionalAuth, Permit, RateLimit, type AuthContext, type Request } from '../common/http.js';
import { MediaModule } from '../media/media.controller.js';
import { ReviewsService } from './reviews.service.js';

@ApiTags('Reviews')
@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService, private readonly audit: AuditService) {}

  @OptionalAuth()
  @Get('products/:slug/reviews')
  list(@Param('slug') slug: string, @Query({ schema: reviewQuerySchema }) q: z.infer<typeof reviewQuerySchema>, @MaybeAuth() auth?: AuthContext) {
    return this.reviews.list(slug, q, auth);
  }

  @OptionalAuth()
  @Get('products/:slug/reviews/eligibility')
  eligibility(@Param('slug') slug: string, @MaybeAuth() auth?: AuthContext) {
    return this.reviews.eligibility(slug, auth);
  }

  @RateLimit({ name: 'review', limit: 10, windowSeconds: 3600 })
  @Post('products/:slug/reviews')
  create(@Param('slug') slug: string, @Body({ schema: reviewSchema }) body: ReviewInput, @Auth() auth: AuthContext) {
    return this.reviews.create(slug, body, auth);
  }

  @HttpCode(200)
  @Post('reviews/:id/helpful')
  vote(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: AuthContext) {
    return this.reviews.vote(id, auth);
  }

  @Permit(['reviews:write'])
  @Get('admin/reviews')
  adminList(@Query({ schema: adminReviewQuery }) q: z.infer<typeof adminReviewQuery>) {
    return this.reviews.adminList(q);
  }

  @Permit(['reviews:write'])
  @Patch('admin/reviews/:id')
  async moderate(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: reviewDecisionSchema }) body: z.infer<typeof reviewDecisionSchema>, @Auth() auth: AuthContext, @Req() req: Request) {
    const row = await this.reviews.moderate(id, body, auth.userId);
    await this.audit.record(req, { action: 'review.moderate', entityType: 'Review', entityId: id, data: { ...body, product: row.product.name } });
    return row;
  }
}

@Module({ imports: [MediaModule], controllers: [ReviewsController], providers: [ReviewsService] })
export class ReviewsModule {}
