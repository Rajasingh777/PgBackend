import { Injectable } from '@nestjs/common';
import { PoolClient } from 'pg';
import { v4 as uuidv4 } from 'uuid';

export interface AuditEntryInput {
  tenantId: string;
  propertyId?: string | null;
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  oldValues?: unknown;
  newValues?: unknown;
  requestId?: string;
  ip?: string | null;
}

@Injectable()
export class AuditService {
  async log(client: PoolClient, entry: AuditEntryInput): Promise<void> {
    await client.query(
      `INSERT INTO audit_logs (tenant_id, property_id, actor_id, action, resource_type, resource_id, old_values, new_values, request_id, ip)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)`,
      [
        entry.tenantId,
        entry.propertyId ?? null,
        entry.actorId ?? null,
        entry.action,
        entry.resourceType,
        entry.resourceId ?? null,
        entry.oldValues !== undefined ? JSON.stringify(entry.oldValues) : null,
        entry.newValues !== undefined ? JSON.stringify(entry.newValues) : null,
        entry.requestId ?? uuidv4(),
        entry.ip ?? null,
      ],
    );
  }
}
