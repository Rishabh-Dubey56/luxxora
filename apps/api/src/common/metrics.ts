import type { NextFunction } from 'express';
import { collectDefaultMetrics, Counter, Histogram, Registry } from '@prometheus-io/client';
import type { Request, Response } from './http.js';

export const registry = new Registry();
collectDefaultMetrics({ register: registry });

const httpDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'API latency by route',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [registry],
});
export const businessEvents = new Counter({
  name: 'luxora_events_total',
  help: 'Orders, payments, refunds and emails by outcome',
  labelNames: ['event'] as const,
  registers: [registry],
});

export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
  const stop = httpDuration.startTimer();
  res.on('finish', () => {
    // The route pattern, never the raw path, so ids do not explode the label set.
    const route = (req.route as { path?: string } | undefined)?.path ?? 'unmatched';
    stop({ method: req.method, route, status: String(res.statusCode) });
  });
  next();
}
