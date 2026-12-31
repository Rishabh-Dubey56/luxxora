import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { CheckoutQuote, PaymentMethod } from '@luxora/shared-types';
import { checkoutQuoteSchema } from '@luxora/validation';
import type { z } from 'zod';
import { CartService } from '../cart/cart.service.js';
import { unavailable } from '../common/errors.js';
import { Auth, type AuthContext } from '../common/http.js';
import { D } from '../common/money.js';
import { OrdersService } from '../orders/orders.service.js';
import { ShippingService } from '../shipping/shipping.service.js';

const METHODS: PaymentMethod[] = ['RAZORPAY', 'COD'];

/** Checks the cart and prices it with the chosen delivery option, using current database values only. */
@ApiTags('Checkout')
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly cart: CartService, private readonly shipping: ShippingService, private readonly orders: OrdersService) {}

  @HttpCode(200)
  @Post('validate')
  async validate(@Auth() auth: AuthContext, @Body({ schema: checkoutQuoteSchema }) body: z.infer<typeof checkoutQuoteSchema>): Promise<CheckoutQuote> {
    const methods = await this.shipping.active();
    const selected = methods.find((m) => m.code === body.shippingMethod) ?? methods[0];
    if (!selected) throw unavailable('NO_SHIPPING', 'Delivery is not set up yet');
    const cart = await this.cart.view({ userId: auth.userId }, selected.code);
    const net = D(cart.subtotal).minus(cart.discount);
    const total = D(cart.total);
    return {
      cart,
      shippingOptions: methods.map((m) => this.shipping.toOption(m, net)),
      selectedShipping: selected.code,
      paymentMethods: METHODS.map((method) => {
        const reason = this.orders.methodProblem(method, total);
        return { method, available: !reason, reason };
      }),
      total: cart.total,
    };
  }
}
