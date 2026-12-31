import { Global, Module } from '@nestjs/common';
import { CartController } from '../cart/cart.controller.js';
import { CartService } from '../cart/cart.service.js';
import { CheckoutController } from '../checkout/checkout.controller.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { PaymentGateway } from '../payments/gateway.js';
import { PaymentsController } from '../payments/payments.controller.js';
import { PaymentsService } from '../payments/payments.service.js';
import { RazorpayGateway } from '../payments/razorpay.gateway.js';
import { RefundsService } from '../payments/refunds.service.js';
import { ShippingService } from '../shipping/shipping.service.js';
import { UsersController } from '../users/users.controller.js';
import { UsersService } from '../users/users.service.js';
import { WishlistController, WishlistService } from '../wishlist/wishlist.controller.js';
import { AdminOrdersController } from './admin-orders.controller.js';
import { InvoiceService } from './invoice.service.js';
import { OrderFlow } from './order-flow.service.js';
import { OrderMailer } from './order-mailer.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { ReturnsService } from './returns.service.js';

/** Cart to delivery. These services share transactions, so they live in one module. */
@Global()
@Module({
  controllers: [CartController, WishlistController, CheckoutController, OrdersController, AdminOrdersController, PaymentsController, UsersController],
  providers: [
    CartService, WishlistService, CouponsService, ShippingService, UsersService, OrderFlow, OrderMailer, OrdersService, ReturnsService, InvoiceService, PaymentsService, RefundsService,
    { provide: PaymentGateway, useClass: RazorpayGateway },
  ],
  exports: [CartService, CouponsService, ShippingService, OrdersService, PaymentsService, RefundsService, UsersService],
})
export class CommerceModule {}
