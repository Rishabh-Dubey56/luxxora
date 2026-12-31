import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { cancelOrderSchema, checkoutSchema, confirmCodSchema, orderListQuery, returnRequestSchema, type CheckoutInput, type ReturnRequestInput } from '@luxora/validation';
import type { z } from 'zod';
import { Auth, IdempotencyKey, Public, RateLimit, type AuthContext, type Response } from '../common/http.js';
import { InvoiceService } from './invoice.service.js';
import { OrdersService } from './orders.service.js';
import { ReturnsService } from './returns.service.js';

export async function sendInvoice(invoices: InvoiceService, id: string, userId: string | null, res: Response) {
  const { number, pdf } = await invoices.forOrder(id, userId);
  const body = await pdf;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${number}.pdf"`);
  res.send(body);
}

@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService, private readonly returns: ReturnsService, private readonly invoices: InvoiceService) {}

  /** Creates an order from the signed-in customer's cart. Repeating a key returns the first order. */
  @RateLimit({ name: 'place-order', limit: 20, windowSeconds: 600 })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @Post()
  place(@Auth() auth: AuthContext, @Body({ schema: checkoutSchema }) body: CheckoutInput, @IdempotencyKey() key: string) {
    return this.orders.place(auth, body, key);
  }

  @Get()
  list(@Auth() auth: AuthContext, @Query({ schema: orderListQuery }) q: z.infer<typeof orderListQuery>) {
    return this.orders.list(auth.userId, q);
  }

  @Public()
  @RateLimit({ name: 'confirm-cod', limit: 30, windowSeconds: 900 })
  @HttpCode(200)
  @Post('confirm-cod')
  confirmCod(@Body({ schema: confirmCodSchema }) body: z.infer<typeof confirmCodSchema>) {
    return this.orders.confirmCod(body.token);
  }

  @Get(':id')
  detail(@Auth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.detail(auth.userId, id);
  }

  /** Cancels an order that is not packed yet and refunds a paid one. Later it records a request that staff answer. */
  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@Auth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body({ schema: cancelOrderSchema }) body: z.infer<typeof cancelOrderSchema>) {
    return this.orders.cancelByCustomer(auth, id, body.reason);
  }

  @HttpCode(200)
  @Post(':id/confirm-cod')
  confirmCodSignedIn(@Auth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.confirmCodSignedIn(auth, id);
  }

  @HttpCode(200)
  @Post(':id/returns')
  requestReturn(@Auth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body({ schema: returnRequestSchema }) body: ReturnRequestInput) {
    return this.returns.request(auth, id, body);
  }

  @RateLimit({ name: 'invoice', limit: 60, windowSeconds: 600 })
  @Get(':id/invoice')
  invoice(@Auth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    return sendInvoice(this.invoices, id, auth.userId, res);
  }
}
