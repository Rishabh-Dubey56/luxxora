import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { CartDto } from '@luxora/shared-types';
import { addCartItemSchema, couponCodeSchema, updateCartItemSchema } from '@luxora/validation';
import type { z } from 'zod';
import { GuestService } from '../auth/guest.service.js';
import { MaybeAuth, OptionalAuth, RateLimit, type AuthContext, type Request, type Response } from '../common/http.js';
import { CartService } from './cart.service.js';

/** Every change answers with the whole recalculated cart, so the browser never does the sums. */
@ApiTags('Cart')
@OptionalAuth()
@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService, private readonly guests: GuestService) {}

  @Get()
  get(@Req() req: Request, @MaybeAuth() auth?: AuthContext): Promise<CartDto> {
    return this.cart.view(this.guests.find(req, auth));
  }

  @HttpCode(200)
  @Post('items')
  async add(@Body({ schema: addCartItemSchema }) body: z.infer<typeof addCartItemSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response, @MaybeAuth() auth?: AuthContext) {
    const owner = this.guests.ensure(req, res, auth);
    await this.cart.add(owner, body.variantId, body.quantity);
    return this.cart.view(owner);
  }

  @Patch('items/:id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: updateCartItemSchema }) body: z.infer<typeof updateCartItemSchema>, @Req() req: Request, @MaybeAuth() auth?: AuthContext) {
    const owner = this.guests.find(req, auth);
    await this.cart.setQuantity(owner, id, body.quantity);
    return this.cart.view(owner);
  }

  @HttpCode(200)
  @Delete('items/:id')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request, @MaybeAuth() auth?: AuthContext) {
    const owner = this.guests.find(req, auth);
    await this.cart.removeItem(owner, id);
    return this.cart.view(owner);
  }

  @RateLimit({ name: 'coupon', limit: 20, windowSeconds: 300 })
  @HttpCode(200)
  @Post('coupon')
  async coupon(@Body({ schema: couponCodeSchema }) body: z.infer<typeof couponCodeSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response, @MaybeAuth() auth?: AuthContext) {
    const owner = this.guests.ensure(req, res, auth);
    await this.cart.applyCoupon(owner, body.code);
    return this.cart.view(owner);
  }

  @HttpCode(200)
  @Delete('coupon')
  async removeCoupon(@Req() req: Request, @MaybeAuth() auth?: AuthContext) {
    const owner = this.guests.find(req, auth);
    await this.cart.removeCoupon(owner);
    return this.cart.view(owner);
  }
}
