import { Controller, Get, Global, HttpCode, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { NotificationDto, Page } from '@luxora/shared-types';
import { pageQuery } from '@luxora/validation';
import type { z } from 'zod';
import { Auth, type AuthContext } from '../common/http.js';
import { toPage } from '../common/paging.js';
import { EmailService } from './email.service.js';
import { NotificationService } from './notification.service.js';

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  async list(@Auth() auth: AuthContext, @Query({ schema: pageQuery }) q: z.infer<typeof pageQuery>): Promise<Page<NotificationDto> & { unread: number }> {
    const { items, total, unread } = await this.notifications.list(auth.userId, q);
    return {
      ...toPage(items.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, link: n.link, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() })), total, q),
      unread,
    };
  }

  @HttpCode(200)
  @Post('read-all')
  async readAll(@Auth() auth: AuthContext) {
    await this.notifications.markRead(auth.userId);
    return { ok: true };
  }

  @HttpCode(200)
  @Post(':id/read')
  async read(@Auth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.notifications.markRead(auth.userId, id);
    return { ok: true };
  }
}

@Global()
@Module({ controllers: [NotificationsController], providers: [EmailService, NotificationService], exports: [EmailService, NotificationService] })
export class NotificationsModule {}
