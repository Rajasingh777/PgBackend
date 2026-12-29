import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { TenantContext } from '../../common/decorators/current-user.decorator';
import { AuditService } from '../../database/audit.service';
import { DatabaseService } from '../../database/database.service';
import {
  AddTenantMemberDto,
  UpdateTenantProfileDto,
  UpdateTenantSettingsDto,
} from './dto/tenants.dto';

@Injectable()
export class TenantsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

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

  async updateMemberStatus(
    tenantId: string,
    membershipId: string,
    status: 'ACTIVE' | 'REVOKED',
  ) {
    return this.db.withTenant(tenantId, async (client) => {
      const cur = await client.query<{ is_owner: boolean }>(
        `SELECT is_owner FROM tenant_memberships WHERE tenant_id = $1 AND id = $2`,
        [tenantId, membershipId],
      );
      if (cur.rows.length === 0) {
        throw new NotFoundException('Organization member not found');
      }
      if (cur.rows[0].is_owner && status === 'REVOKED') {
        throw new ForbiddenException('Organization owner cannot be deactivated');
      }

      const res = await client.query(
        `UPDATE tenant_memberships SET status = $3
         WHERE tenant_id = $1 AND id = $2
         RETURNING id AS membership_id, tenant_id, user_id, is_owner, status, created_at`,
        [tenantId, membershipId, status],
      );
      await this.audit.log(client, {
        tenantId,
        action: 'tenant.member.status_update',
        resourceType: 'tenant_memberships',
        resourceId: membershipId,
        newValues: { status },
      });
      return res.rows[0];
    });
  }

  async getAuditLogs(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT id, tenant_id, property_id, actor_id, action, resource_type, resource_id, old_values, new_values, request_id, ip, created_at
         FROM audit_logs
         WHERE tenant_id = $1
         ORDER BY created_at DESC
         LIMIT 100`,
        [tenantId],
      );
      return res.rows;
    });
  }

  async resetMemberPassword(
    tenant: TenantContext,
    actorId: string,
    membershipId: string,
    newPassword: string,
    confirmNewPassword: string,
  ) {
    if (newPassword !== confirmNewPassword) {
      throw new BadRequestException('New password and confirm password do not match');
    }

    const member = await this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query<{ user_id: string; is_owner: boolean }>(
        `SELECT user_id, is_owner FROM tenant_memberships WHERE tenant_id = $1 AND id = $2`,
        [tenant.tenantId, membershipId],
      );
      if (res.rows.length === 0) {
        throw new NotFoundException('Organization member not found');
      }
      if (res.rows[0].is_owner) {
        throw new ForbiddenException(
          'Cannot reset Organization Owner password from tenant panel',
        );
      }
      return res.rows[0];
    });

    const passwordHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
    });

    await this.db.withAuth(async (client) => {
      await client.query(
        `UPDATE users SET password_hash = $2, failed_login_count = 0, locked_until = NULL WHERE id = $1`,
        [member.user_id, passwordHash],
      );
      await client.query(
        `UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
        [member.user_id],
      );
    });

    await this.db.withTenant(tenant.tenantId, async (client) => {
      await this.audit.log(client, {
        tenantId: tenant.tenantId,
        actorId,
        action: 'tenant.member.password_reset',
        resourceType: 'tenant_memberships',
        resourceId: membershipId,
        newValues: { userId: member.user_id },
      });
    });

    return { reset: true, membershipId, userId: member.user_id };
  }

  async getContext(tenant: TenantContext) {
    return this.db.withTenant(tenant.tenantId, async (client) => {
      const tRes = await client.query(
        `SELECT t.id, t.name, t.slug, t.status, ts.timezone, ts.currency, ts.settings
         FROM tenants t
         LEFT JOIN tenant_settings ts ON ts.tenant_id = t.id
         WHERE t.id = $1`,
        [tenant.tenantId],
      );
      const propRes = await client.query(
        `SELECT id, code, name, property_type, city, status
         FROM properties
         WHERE tenant_id = $1
           AND deleted_at IS NULL
           AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[]))
         ORDER BY name ASC`,
        [tenant.tenantId, tenant.propertyIds],
      );

      const settingsObj =
        (tRes.rows[0]?.settings as Record<string, unknown> | undefined) ?? {};
      const enabledModules = (settingsObj.enabledModules as
        | Record<string, boolean>
        | undefined) ?? {
        dashboard: true,
        properties: true,
        residents: true,
        finance: true,
        expenses: true,
        complaints: true,
        gatePass: true,
        visitors: true,
        assets: true,
        utilities: true,
        mess: true,
        laundry: true,
        housekeeping: true,
        staff: true,
        approvals: true,
        reports: true,
      };

      return {
        tenant: tRes.rows[0] ?? null,
        isOwner: tenant.isOwner,
        permissions: tenant.permissions,
        enabledModules,
        properties: propRes.rows,
      };
    });
  }
}
