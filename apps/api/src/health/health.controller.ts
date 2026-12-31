import { Controller, Get, Headers, HttpStatus, Inject, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { safeEqual } from '../common/crypto.js';
import { notFound } from '../common/errors.js';
import { Public, type Response } from '../common/http.js';
import { registry } from '../common/metrics.js';
import { PrismaService } from '../common/prisma.service.js';
import { RedisService } from '../common/redis.service.js';
import { ENV, type Env } from '../config/env.js';

@ApiTags('Operations')
@Public()
@Controller()
export class HealthController {
  constructor(@Inject(ENV) private readonly env: Env, private readonly prisma: PrismaService, private readonly redis: RedisService) {}

  /** The process is up. */
  @Get('health')
  live() {
    return { status: 'ok' };
  }

  /** The process can serve traffic. Load balancers should use this one. */
  @Get('health/ready')
  async ready(@Res({ passthrough: true }) res: Response) {
    const check = async (run: () => Promise<unknown>) => {
      try {
        await run();
        return 'ok' as const;
      } catch {
        return 'down' as const;
      }
    };
    const [database, redis] = await Promise.all([check(() => this.prisma.$queryRaw`SELECT 1`), check(() => this.redis.client.ping())]);
    const ok = database === 'ok' && redis === 'ok';
    if (!ok) res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status: ok ? 'ok' : 'down', database, redis };
  }

  /** Prometheus metrics. Hidden unless METRICS_TOKEN is set and sent as a bearer token. */
  @Get('metrics')
  async metrics(@Res() res: Response, @Headers('authorization') authorization?: string) {
    const token = this.env.METRICS_TOKEN;
    if (!token || !safeEqual(authorization ?? '', `Bearer ${token}`)) throw notFound();
    res.setHeader('Content-Type', registry.contentType);
    res.send(await registry.metrics());
  }
}
