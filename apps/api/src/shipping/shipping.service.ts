import { Injectable } from '@nestjs/common';
import type { ShippingMethod } from '@luxora/database';
import type { ShippingOption } from '@luxora/shared-types';
import { str, ZERO, type Dec } from '../common/money.js';
import { PrismaService, type Db } from '../common/prisma.service.js';

const addDays = (n: number) => new Date(Date.now() + n * 86_400_000);

@Injectable()
export class ShippingService {
  constructor(private readonly prisma: PrismaService) {}

  active(db: Db = this.prisma): Promise<ShippingMethod[]> {
    return db.shippingMethod.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { price: 'asc' }] });
  }

  /** Free above the threshold, measured after discounts. */
  fee(method: ShippingMethod, netItems: Dec): Dec {
    if (netItems.isZero()) return ZERO;
    return method.freeAbove && netItems.greaterThanOrEqualTo(method.freeAbove) ? ZERO : method.price;
  }

  window(method: ShippingMethod): { from: Date; to: Date } {
    return { from: addDays(method.minDays), to: addDays(method.maxDays) };
  }

  toOption(method: ShippingMethod, netItems: Dec): ShippingOption {
    const w = this.window(method);
    return { code: method.code, name: method.name, description: method.description, fee: str(this.fee(method, netItems)), estimatedFrom: w.from.toISOString(), estimatedTo: w.to.toISOString() };
  }
}
