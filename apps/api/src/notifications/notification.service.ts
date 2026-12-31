import { Injectable } from '@nestjs/common';
import type { PermissionKey } from '@luxora/shared-types';
import { PrismaService, type Db } from '../common/prisma.service.js';

interface Notice {
  type: 'order' | 'payment' | 'refund' | 'return' | 'account' | 'stock' | 'support' | 'review';
  title: string;
  body: string;
  link?: string;
}

@Injectable()
export class NotificationService {
  constructor(private readonly prisma: PrismaService) {}

  /** In-app notice, skipped when the member turned them off. */
  async notify(db: Db, userId: string, notice: Notice): Promise<void> {
    const user = await db.user.findUnique({ where: { id: userId }, select: { inAppUpdates: true } });
    if (user?.inAppUpdates) await db.notification.create({ data: { userId, ...notice } });
  }

  /** Tells every staff member who holds a permission. */
  async notifyStaff(db: Db, permission: PermissionKey, notice: Notice): Promise<void> {
    const staff = await db.user.findMany({
      where: { status: 'ACTIVE', roles: { some: { role: { permissions: { some: { permission: { key: permission } } } } } } },
      select: { id: true },
    });
    if (staff.length) await db.notification.createMany({ data: staff.map((s) => ({ userId: s.id, ...notice })) });
  }

  async list(userId: string, page: { page: number; pageSize: number }) {
    const [items, total, unread] = await Promise.all([
      this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, skip: (page.page - 1) * page.pageSize, take: page.pageSize }),
      this.prisma.notification.count({ where: { userId } }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items, total, unread };
  }

  async markRead(userId: string, id?: string): Promise<void> {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null, ...(id && { id }) }, data: { readAt: new Date() } });
  }
}
