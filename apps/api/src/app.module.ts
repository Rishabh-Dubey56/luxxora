import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminModule } from './admin/admin.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { AuthGuard, CsrfGuard, PermissionGuard, RateLimitGuard } from './auth/guards.js';
import { CoreModule } from './common/core.module.js';
import { ContentModule } from './content/content.controller.js';
import { HealthController } from './health/health.controller.js';
import { JobsService } from './jobs/jobs.service.js';
import { MediaModule } from './media/media.controller.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { CommerceModule } from './orders/commerce.module.js';
import { CatalogModule } from './products/catalog.module.js';
import { ReviewsModule } from './reviews/reviews.controller.js';
import { SupportModule } from './support/support.module.js';

@Module({
  imports: [CoreModule, NotificationsModule, AuthModule, CatalogModule, CommerceModule, ReviewsModule, ContentModule, SupportModule, MediaModule, AdminModule],
  controllers: [HealthController],
  providers: [
    JobsService,
    // Order matters: cheap refusals first, identity next, permissions last.
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
})
export class AppModule {}
