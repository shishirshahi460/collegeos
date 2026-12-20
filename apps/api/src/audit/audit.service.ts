import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditLog } from './schemas/audit-log.schema';

export interface AuditEntry {
  action: string;
  actorUserId?: string;
  collegeId?: string;
  ip?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@InjectModel(AuditLog.name) private readonly model: Model<AuditLog>) {}

  async log(entry: AuditEntry): Promise<void> {
    try {
      await this.model.create({
        action: entry.action,
        actorUserId: entry.actorUserId ? new Types.ObjectId(entry.actorUserId) : undefined,
        collegeId: entry.collegeId ? new Types.ObjectId(entry.collegeId) : undefined,
        ip: entry.ip,
        userAgent: entry.userAgent,
        metadata: entry.metadata,
      });
    } catch (err) {
      // Audit failure le login/request lai rokdaina, tara server log ma dekhaune.
      this.logger.error(`Failed to write audit log: ${String(err)}`);
    }
  }
}