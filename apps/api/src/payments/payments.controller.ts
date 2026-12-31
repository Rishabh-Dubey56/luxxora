import { Body, Controller, Headers, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import type { RefundDto } from '@luxora/shared-types';
import { createPaymentSchema, refundSchema, verifyPaymentSchema } from '@luxora/validation';
import type { z } from 'zod';
import { AuditService } from '../common/audit.service.js';
import { Auth, IdempotencyKey, Permit, Public, RateLimit, SkipCsrf, StepUp, type AuthContext, type Request } from '../common/http.js';
import { str } from '../common/money.js';
import { PaymentsService } from './payments.service.js';
import { RefundsService } from './refunds.service.js';

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService, private readonly refunds: RefundsService, private readonly audit: AuditService) {}

  @RateLimit({ name: 'payment', limit: 30, windowSeconds: 600 })
  @HttpCode(200)
  @Post('create')
  create(@Auth() auth: AuthContext, @Body({ schema: createPaymentSchema }) body: z.infer<typeof createPaymentSchema>) {
    return this.payments.create(auth, body.orderId);
  }

  @RateLimit({ name: 'payment', limit: 30, windowSeconds: 600 })
  @HttpCode(200)
  @Post('verify')
  verify(@Auth() auth: AuthContext, @Body({ schema: verifyPaymentSchema }) body: z.infer<typeof verifyPaymentSchema>) {
    return this.payments.verify(auth, body);
  }

  /** Called by Razorpay's servers. The signature over the raw body is the authentication. */
  @Public()
  @SkipCsrf()
  @RateLimit({ name: 'webhook', limit: 1200, windowSeconds: 60 })
  @HttpCode(200)
  @Post('webhook')
  webhook(@Req() req: Request, @Headers('x-razorpay-signature') signature?: string, @Headers('x-razorpay-event-id') eventId?: string) {
    return this.payments.webhook(req.rawBody, signature, eventId);
  }

  /** `id` is the order to refund. */
  @Permit(['orders:refund'])
  @StepUp()
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @HttpCode(200)
  @Post(':id/refund')
  async refund(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: refundSchema }) body: z.infer<typeof refundSchema>,
    @IdempotencyKey() key: string,
    @Auth() auth: AuthContext,
    @Req() req: Request,
  ): Promise<RefundDto> {
    const r = await this.refunds.byStaff(id, body, key, auth.userId);
    await this.audit.record(req, { action: 'payment.refund', entityType: 'Order', entityId: id, data: { refundId: r.id, amount: body.amount, reason: body.reason, status: r.status } });
    return { id: r.id, amount: str(r.amount), status: r.status, reason: r.reason, createdAt: r.createdAt.toISOString(), processedAt: r.processedAt?.toISOString() ?? null };
  }
}
