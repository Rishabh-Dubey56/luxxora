import { Injectable } from '@nestjs/common';
import { MAX_QTY_PER_LINE } from '@luxora/shared-types';
import { randomToken, sha256 } from '../common/crypto.js';
import type { AuthContext, Request, Response } from '../common/http.js';
import { PrismaService } from '../common/prisma.service.js';
import { cookieOf, COOKIES, CookieService } from './cookies.js';

/** Who a cart or wishlist belongs to. */
export type Owner = { userId: string } | { guestTokenHash: string };

@Injectable()
export class GuestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cookies: CookieService,
  ) {}

  find(req: Request, auth?: AuthContext): Owner | null {
    if (auth) return { userId: auth.userId };
    const token = cookieOf(req, COOKIES.guest);
    return token ? { guestTokenHash: sha256(token) } : null;
  }

  /** Same as `find`, but hands a new visitor a guest token so their first item has somewhere to live. */
  ensure(req: Request, res: Response, auth?: AuthContext): Owner {
    const owner = this.find(req, auth);
    if (owner) return owner;
    const token = randomToken();
    this.cookies.setGuest(res, token);
    return { guestTokenHash: sha256(token) };
  }

  /** Moves the guest cart and wishlist into the account, then forgets the guest token. Runs once per token. */
  async mergeInto(userId: string, req: Request, res: Response): Promise<void> {
    const token = cookieOf(req, COOKIES.guest);
    if (!token) return;
    const guestTokenHash = sha256(token);
    await this.prisma.tx(async (tx) => {
      const guestCart = await tx.cart.findUnique({ where: { guestTokenHash }, include: { items: { include: { variant: { include: { inventory: true } } } } } });
      if (guestCart) {
        // Deleting first claims the cart, so two sign-ins racing on one token cannot both merge it.
        const claimed = await tx.cart.deleteMany({ where: { id: guestCart.id } });
        if (claimed.count === 1 && guestCart.items.length) {
          const cart = await tx.cart.upsert({ where: { userId }, create: { userId, couponId: guestCart.couponId }, update: { updatedAt: new Date() }, include: { items: true } });
          for (const item of guestCart.items) {
            const mine = cart.items.find((x) => x.variantId === item.variantId);
            const available = (item.variant.inventory?.onHand ?? 0) - (item.variant.inventory?.reserved ?? 0);
            const ceiling = Math.min(MAX_QTY_PER_LINE, Math.max(available, mine?.quantity ?? 1));
            const quantity = Math.min((mine?.quantity ?? 0) + item.quantity, ceiling);
            await tx.cartItem.upsert({
              where: { cartId_variantId: { cartId: cart.id, variantId: item.variantId } },
              create: { cartId: cart.id, variantId: item.variantId, quantity, priceAtAdd: item.priceAtAdd },
              update: { quantity },
            });
          }
        }
      }
      const guestList = await tx.wishlist.findUnique({ where: { guestTokenHash }, include: { items: true } });
      if (guestList) {
        await tx.wishlist.delete({ where: { id: guestList.id } });
        if (guestList.items.length) {
          const list = await tx.wishlist.upsert({ where: { userId }, create: { userId }, update: {} });
          await tx.wishlistItem.createMany({ data: guestList.items.map((i) => ({ wishlistId: list.id, productId: i.productId })), skipDuplicates: true });
        }
      }
    });
    this.cookies.clearGuest(res);
  }
}
