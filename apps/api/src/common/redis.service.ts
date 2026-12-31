import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';
import { ENV, type Env } from '../config/env.js';
import { LOGGER } from './logger.js';

/** Counts a hit and returns [count, secondsLeft] in one round trip. */
const HIT = `local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return {c, redis.call('TTL', KEYS[1])}`;
const UNLOCK = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;

@Injectable()
export class RedisService implements OnApplicationShutdown {
  readonly client: Redis;

  constructor(
    @Inject(ENV) env: Env,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    this.client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2, enableOfflineQueue: true, connectTimeout: 5000 });
    this.client.on('error', (err: Error) => this.logger.warn({ err: err.message }, 'redis error'));
  }

  async hit(key: string, windowSeconds: number): Promise<{ count: number; ttl: number }> {
    const [count, ttl] = (await this.client.eval(HIT, 1, key, windowSeconds)) as [number, number];
    return { count, ttl };
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.client.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  }

  /** Runs `fn` on one instance at a time; others skip the turn. */
  async withLock(name: string, ttlMs: number, fn: () => Promise<void>): Promise<boolean> {
    const id = randomUUID();
    const got = await this.client.set(`lock:${name}`, id, 'PX', ttlMs, 'NX');
    if (!got) return false;
    try {
      await fn();
    } finally {
      await this.client.eval(UNLOCK, 1, `lock:${name}`, id);
    }
    return true;
  }

  /**
   * Read-through cache for public catalogue data. Keys carry a version number, so
   * `bump` makes every older entry unreachable at once. Redis trouble falls back to the database.
   */
  async cached<T>(space: string, key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
    let full: string;
    try {
      const version = (await this.client.get(`ver:${space}`)) ?? '0';
      full = `cache:${space}:${version}:${key}`;
      const hit = await this.getJson<T>(full);
      if (hit !== null) return hit;
    } catch {
      return load();
    }
    const value = await load();
    if (value !== null && value !== undefined) await this.setJson(full, value, ttlSeconds).catch(() => undefined);
    return value;
  }

  async bump(space: string): Promise<void> {
    await this.client.incr(`ver:${space}`).catch(() => undefined);
  }

  onApplicationShutdown() {
    this.client.disconnect();
  }
}
