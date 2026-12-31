import { Injectable } from '@nestjs/common';
import type { Prisma } from '@luxora/database';
import { clientInfo, type Request } from './http.js';
import { PrismaService, type Db } from './prisma.service.js';

interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  data?: Record<string, unknown>;
}

/** Who did what in the back office. Rows are append-only at the database level. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(req: Request, entry: AuditEntry, db: Db = this.prisma): Promise<void> {
    await db.auditLog.create({
      data: {
        actorId: req.auth?.userId,
        actorEmail: req.auth?.email,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        data: JSON.parse(JSON.stringify(entry.data ?? {})) as Prisma.InputJsonValue,
        ...clientInfo(req),
      },
    });
  }
}
