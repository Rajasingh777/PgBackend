import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { DatabaseService } from '../../database/database.service';
import {
  AddTenantMemberDto,
  UpdateTenantProfileDto,
  UpdateTenantSettingsDto,
} from './dto/tenants.dto';

@Injectable()
export class TenantsService {
  constructor(private readonly db: DatabaseService) {}

  async getProfile(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT id, name, slug, status, created_at, updated_at
         FROM tenants WHERE id = $1`,
        [tenantId],
      );
      if (res.rows.length === 0) throw new NotFoundException('Tenant not found');
      return res.rows[0];
    });
  }

  async updateProfile(tenantId: string, dto: UpdateTenantProfileDto) {
    return this.db.withTenant(tenantId, async (client) => {
      if (!dto.name) return this.getProfile(tenantId);
      const res = await client.query(
        `UPDATE tenants SET name = $1 WHERE id = $2 RETURNING id, name, slug, status`,
        [dto.name, tenantId],
      );
      return res.rows[0];
    });
  }

  async getSettings(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT tenant_id, timezone, currency, agreement_required, settings, updated_at
         FROM tenant_settings WHERE tenant_id = $1`,
        [tenantId],
      );
      return res.rows[0] ?? null;
    });
  }

  async updateSettings(tenantId: string, dto: UpdateTenantSettingsDto) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE tenant_settings
         SET timezone = coalesce($2, timezone),
             currency = coalesce($3, currency),
             agreement_required = coalesce($4, agreement_required),
             settings = coalesce($5::jsonb, settings)
         WHERE tenant_id = $1
         RETURNING tenant_id, timezone, currency, agreement_required, settings, updated_at`,
        [
          tenantId,
          dto.timezone ?? null,
          dto.currency ?? null,
          dto.agreementRequired ?? null,
          dto.settings ? JSON.stringify(dto.settings) : null,
        ],
      );
      return res.rows[0];
    });
  }

  async getSubscription(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const subRes = await client.query(
        `SELECT s.id, s.status, s.starts_at, s.ends_at,
                sp.code AS plan_code, sp.name AS plan_name, sp.monthly_price, sp.currency
         FROM subscriptions s
         JOIN subscription_plans sp ON sp.id = s.plan_id
         WHERE s.tenant_id = $1 AND s.status NOT IN ('CANCELLED', 'EXPIRED')
         LIMIT 1`,
        [tenantId],
      );

      const usageRes = await client.query(
        `SELECT
           (SELECT count(*)::int FROM properties WHERE tenant_id = $1 AND deleted_at IS NULL) AS properties_used,
           (SELECT count(*)::int FROM beds WHERE tenant_id = $1 AND status <> 'RETIRED') AS beds_used,
           (SELECT count(*)::int FROM tenant_memberships WHERE tenant_id = $1 AND status = 'ACTIVE') AS members_used`,
        [tenantId],
      );

      return {
        subscription: subRes.rows[0] ?? null,
        usage: usageRes.rows[0],
      };
    });
  }

  async listMembers(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT tm.id AS membership_id, tm.user_id, tm.is_owner, tm.status, tm.created_at,
                u.email, u.phone, up.full_name
         FROM tenant_memberships tm
         JOIN users u ON u.id = tm.user_id
         LEFT JOIN user_profiles up ON up.user_id = tm.user_id
         WHERE tm.tenant_id = $1
         ORDER BY tm.is_owner DESC, tm.created_at ASC`,
        [tenantId],
      );
      return res.rows;
    });
  }

  async addMember(tenantId: string, dto: AddTenantMemberDto) {
    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    const userId = await this.db.withAuth(async (client) => {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE email = $1`,
        [dto.email],
      );
      if (existing.rows.length > 0) return existing.rows[0].id;

      const uRes = await client.query<{ id: string }>(
        `INSERT INTO users (email, phone, password_hash, status, email_verified_at)
         VALUES ($1, $2, $3, 'ACTIVE', now()) RETURNING id`,
        [dto.email, dto.phone ?? null, passwordHash],
      );
      await client.query(
        `INSERT INTO user_profiles (user_id, full_name) VALUES ($1, $2)`,
        [uRes.rows[0].id, dto.fullName],
      );
      return uRes.rows[0].id;
    });

    return this.db.withTenant(tenantId, async (client) => {
      const dup = await client.query(
        `SELECT id FROM tenant_memberships WHERE tenant_id = $1 AND user_id = $2`,
        [tenantId, userId],
      );
      if (dup.rows.length > 0) {
        throw new ConflictException('User is already a member of this organization');
      }
      const res = await client.query(
        `INSERT INTO tenant_memberships (tenant_id, user_id, is_owner, status)
         VALUES ($1, $2, false, 'ACTIVE')
         RETURNING id AS membership_id, tenant_id, user_id, is_owner, status, created_at`,
        [tenantId, userId],
      );
      return res.rows[0];
    });
  }
}
