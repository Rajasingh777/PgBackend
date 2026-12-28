import { ForbiddenException, Injectable } from '@nestjs/common';
import { TenantContext } from '../../common/decorators/current-user.decorator';
import { DatabaseService } from '../../database/database.service';

@Injectable()
export class ReportsService {
  constructor(private readonly db: DatabaseService) {}

  private assertPropertyScope(tenant: TenantContext, propertyId?: string) {
    if (
      propertyId &&
      tenant.propertyIds !== null &&
      !tenant.propertyIds.includes(propertyId)
    ) {
      throw new ForbiddenException('You do not have access to this property');
    }
  }

  async getOverview(tenant: TenantContext, propertyId?: string) {
    this.assertPropertyScope(tenant, propertyId);

    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT
           (SELECT count(*)::int FROM properties
            WHERE tenant_id = $1 AND deleted_at IS NULL
              AND ($2::uuid IS NULL OR id = $2)
              AND ($3::uuid[] IS NULL OR id = ANY($3::uuid[]))) AS total_properties,
           (SELECT count(*)::int FROM beds
            WHERE tenant_id = $1 AND status <> 'RETIRED'
              AND ($2::uuid IS NULL OR property_id = $2)
              AND ($3::uuid[] IS NULL OR property_id = ANY($3::uuid[]))) AS total_beds,
           (SELECT count(*)::int FROM bed_allocations
            WHERE tenant_id = $1 AND status = 'ACTIVE'
              AND ($2::uuid IS NULL OR property_id = $2)
              AND ($3::uuid[] IS NULL OR property_id = ANY($3::uuid[]))) AS occupied_beds,
           (SELECT coalesce(sum(amount), 0)::numeric(12,2) FROM payments
            WHERE tenant_id = $1 AND status = 'SUCCESS'
              AND ($2::uuid IS NULL OR property_id = $2)
              AND ($3::uuid[] IS NULL OR property_id = ANY($3::uuid[]))) AS total_collected,
           (SELECT coalesce(sum(outstanding), 0)::numeric(12,2) FROM invoice_balances
            WHERE tenant_id = $1
              AND ($2::uuid IS NULL OR property_id = $2)
              AND ($3::uuid[] IS NULL OR property_id = ANY($3::uuid[]))) AS total_outstanding,
           (SELECT coalesce(sum(amount), 0)::numeric(12,2) FROM expenses
            WHERE tenant_id = $1 AND approval_status = 'APPROVED'
              AND ($2::uuid IS NULL OR property_id = $2)
              AND ($3::uuid[] IS NULL OR property_id = ANY($3::uuid[]))) AS total_approved_expenses,
           (SELECT count(*)::int FROM complaints
            WHERE tenant_id = $1 AND status NOT IN ('RESOLVED','CLOSED','REJECTED')
              AND ($2::uuid IS NULL OR property_id = $2)
              AND ($3::uuid[] IS NULL OR property_id = ANY($3::uuid[]))) AS open_complaints`,
        [tenant.tenantId, propertyId ?? null, tenant.propertyIds],
      );
      return res.rows[0];
    });
  }

  async listAnnouncements(tenant: TenantContext, propertyId?: string) {
    this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `SELECT * FROM announcements
         WHERE tenant_id = $1
           AND ($2::uuid IS NULL OR property_id = $2 OR property_id IS NULL)
         ORDER BY published_at DESC NULLS LAST`,
        [tenant.tenantId, propertyId ?? null],
      );
      return res.rows;
    });
  }

  async createAnnouncement(
    tenant: TenantContext,
    title: string,
    body: string,
    propertyId?: string,
  ) {
    this.assertPropertyScope(tenant, propertyId);
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO announcements (tenant_id, property_id, title, body, published_at)
         VALUES ($1, $2, $3, $4, now())
         RETURNING *`,
        [tenant.tenantId, propertyId ?? null, title, body],
      );
      return res.rows[0];
    });
  }
}
