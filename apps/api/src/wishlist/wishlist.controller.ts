import { Body, Controller, Delete, Get, HttpCode, Injectable, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { WishlistDto } from '@luxora/shared-types';
import { wishlistItemSchema } from '@luxora/validation';
import type { z } from 'zod';
import { GuestService, type Owner } from '../auth/guest.service.js';
import { badRequest, notFound } from '../common/errors.js';
import { MaybeAuth, OptionalAuth, type AuthContext, type Request, type Response } from '../common/http.js';
import { PrismaService } from '../common/prisma.service.js';
import { ProductsService } from '../products/products.service.js';

const MAX_ITEMS = 200;

@Injectable()
export class WishlistService {
  constructor(private readonly prisma: PrismaService, private readonly products: ProductsService) {}

  async view(owner: Owner | null): Promise<WishlistDto> {
    const list = owner ? await this.prisma.wishlist.findUnique({ where: owner, include: { items: { orderBy: { createdAt: 'desc' } } } }) : null;
    const items = list?.items ?? [];
    const cards = new Map((await this.products.cards(items.map((i) => i.productId))).map((c) => [c.id, c]));
    const visible = items.flatMap((i) => {
      const card = cards.get(i.productId);
      return card ? [{ ...card, addedAt: i.createdAt.toISOString() }] : [];
    });
    return { items: visible, productIds: visible.map((v) => v.id) };
  }

  async add(owner: Owner, productId: string): Promise<void> {
    const product = await this.prisma.product.findFirst({ where: { id: productId, status: 'ACTIVE' }, select: { id: true } });
    if (!product) throw notFound('Product');
    const list = await this.prisma.wishlist.upsert({ where: owner, create: owner, update: { updatedAt: new Date() }, include: { _count: { select: { items: true } } } });
    if (list._count.items >= MAX_ITEMS) throw badRequest('WISHLIST_FULL', `A wishlist holds up to ${MAX_ITEMS} items`);
    await this.prisma.wishlistItem.createMany({ data: [{ wishlistId: list.id, productId }], skipDuplicates: true });
  }

  async remove(owner: Owner | null, productId: string): Promise<void> {
    if (owner) await this.prisma.wishlistItem.deleteMany({ where: { productId, wishlist: owner } });
  }
}

@ApiTags('Wishlist')
@OptionalAuth()
@Controller('wishlist')
export class WishlistController {
  constructor(private readonly wishlist: WishlistService, private readonly guests: GuestService) {}

  @Get()
  get(@Req() req: Request, @MaybeAuth() auth?: AuthContext) {
    return this.wishlist.view(this.guests.find(req, auth));
  }

  @HttpCode(200)
  @Post()
  async add(@Body({ schema: wishlistItemSchema }) body: z.infer<typeof wishlistItemSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response, @MaybeAuth() auth?: AuthContext) {
    const owner = this.guests.ensure(req, res, auth);
    await this.wishlist.add(owner, body.productId);
    return this.wishlist.view(owner);
  }

  @HttpCode(200)
  @Delete(':productId')
  async remove(@Param('productId', ParseUUIDPipe) productId: string, @Req() req: Request, @MaybeAuth() auth?: AuthContext) {
    const owner = this.guests.find(req, auth);
    await this.wishlist.remove(owner, productId);
    return this.wishlist.view(owner);
  }
}
