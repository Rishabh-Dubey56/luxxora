import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { adminOrderQuery, adminReturnQuery, cancelAnswerSchema, orderNoteSchema, orderStatusSchema, returnDecisionSchema, type OrderStatusInput, type ReturnDecisionInput } from '@luxora/validation';
import type { z } from 'zod';
import { AuditService } from '../common/audit.service.js';
import { Auth, Permit, StepUp, type AuthContext, type Request, type Response } from '../common/http.js';
import { RefundsService } from '../payments/refunds.service.js';
import { InvoiceService } from './invoice.service.js';
import { sendInvoice } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { ReturnsService } from './returns.service.js';

@ApiTags('Admin: orders')
@Controller('admin')
export class AdminOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly returns: ReturnsService,
    private readonly refunds: RefundsService,
    private readonly invoices: InvoiceService,
    private readonly audit: AuditService,
  ) {}

  @Permit(['orders:read'])
  @Get('orders')
  list(@Query({ schema: adminOrderQuery }) q: z.infer<typeof adminOrderQuery>) {
    return this.orders.adminList(q);
  }

  @Permit(['orders:read'])
  @Get('orders/:id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.orders.adminDetail(id);
  }

  @Permit(['orders:read'])
  @Get('orders/:id/invoice')
  invoice(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    return sendInvoice(this.invoices, id, null, res);
  }

  @Permit(['orders:write'])
  @Patch('orders/:id/status')
  async status(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: orderStatusSchema }) body: OrderStatusInput, @Auth() auth: AuthContext, @Req() req: Request) {
    const order = await this.orders.advance(id, body, auth.userId);
    await this.audit.record(req, { action: 'order.status', entityType: 'Order', entityId: id, data: { number: order.number, to: body.status, note: body.note } });
    return order;
  }

  /** Answers a request to cancel with "not possible". To accept it, set the status to CANCELLED. */
  @Permit(['orders:write'])
  @HttpCode(200)
  @Post('orders/:id/decline-cancel')
  async declineCancel(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: cancelAnswerSchema }) body: z.infer<typeof cancelAnswerSchema>, @Auth() auth: AuthContext, @Req() req: Request) {
    const order = await this.orders.declineCancel(id, body.answer, auth.userId);
    await this.audit.record(req, { action: 'order.cancel_declined', entityType: 'Order', entityId: id, data: { number: order.number, answer: body.answer } });
    return order;
  }

  @Permit(['orders:write', 'support:write'])
  @HttpCode(200)
  @Post('orders/:id/notes')
  async note(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: orderNoteSchema }) body: z.infer<typeof orderNoteSchema>, @Auth() auth: AuthContext, @Req() req: Request) {
    const order = await this.orders.addNote(id, body.note, auth.userId);
    await this.audit.record(req, { action: 'order.note', entityType: 'Order', entityId: id, data: { number: order.number, note: body.note } });
    return order;
  }

  @Permit(['orders:refund'])
  @StepUp()
  @HttpCode(200)
  @Post('refunds/:id/retry')
  async retryRefund(@Param('id', ParseUUIDPipe) id: string, @Auth() auth: AuthContext, @Req() req: Request) {
    const refund = await this.refunds.retryFailed(id, auth.userId);
    await this.audit.record(req, { action: 'payment.refund_retry', entityType: 'Order', entityId: refund.orderId, data: { refundId: refund.id, status: refund.status } });
    return this.orders.adminDetail(refund.orderId);
  }

  @Permit(['orders:read'])
  @Get('returns')
  listReturns(@Query({ schema: adminReturnQuery }) q: z.infer<typeof adminReturnQuery>) {
    return this.returns.list(q);
  }

  @Permit(['orders:write'])
  @Patch('returns/:id')
  async decide(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: returnDecisionSchema }) body: ReturnDecisionInput, @Auth() auth: AuthContext, @Req() req: Request) {
    const { orderId } = await this.returns.decide(id, body, auth.userId);
    await this.audit.record(req, { action: `return.${body.status.toLowerCase()}`, entityType: 'ReturnRequest', entityId: id, data: { orderId, note: body.note } });
    return this.orders.adminDetail(orderId);
  }
}
