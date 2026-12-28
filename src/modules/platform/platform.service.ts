import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseService } from '../../database/database.service';
import {
  BootstrapRootDto,
  CreateTenantDto,
  UpdateTenantStatusDto,
} from './dto/platform.dto';

@Injectable()
export class PlatformService {
  constructor(private readonly db: DatabaseService) {}

  async bootstrapRoot(dto: BootstrapRootDto, ip?: string) {
    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    return this.db.withPlatform(async (client) => {
      const existingRoot = await client.query(
        `SELECT id FROM platform_users WHERE is_root = true`,
      );
      if (existingRoot.rows.length > 0) {
        throw new ConflictException('Root Platform Owner already exists');
      }

      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, status, email_verified_at)
         VALUES ($1, $2, 'ACTIVE', now())
         RETURNING id`,
        [dto.email, passwordHash],
      );
      const userId = userRes.rows[0].id;

      await client.query(
        `INSERT INTO user_profiles (user_id, full_name) VALUES ($1, $2)`,
        [userId, dto.fullName],
      );

      const platRes = await client.query<{ id: string }>(
        `INSERT INTO platform_users (user_id, is_root, status)
         VALUES ($1, true, 'ACTIVE')
         RETURNING id`,
        [userId],
      );

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, 'platform.root.bootstrap', 'platform_users', $1, 'Initial root owner bootstrap', $2, $3)`,
        [platRes.rows[0].id, uuidv4(), ip ?? null],
      );

      return {
        platformUserId: platRes.rows[0].id,
        userId,
        email: dto.email,
        isRoot: true,
      };
    });
  }

  async getDashboard(platformUserId: string, ip?: string) {
    return this.db.withPlatform(async (client) => {
      const stats = await client.query(
        `SELECT
           (SELECT count(*)::int FROM tenants) AS total_tenants,
           (SELECT count(*)::int FROM tenants WHERE status = 'ACTIVE') AS active_tenants,
           (SELECT count(*)::int FROM properties WHERE deleted_at IS NULL) AS total_properties,
           (SELECT count(*)::int FROM beds WHERE status <> 'RETIRED') AS total_beds,
           (SELECT count(*)::int FROM residents WHERE deleted_at IS NULL) AS total_residents`,
      );

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, reason, request_id, ip)
         VALUES ($1, 'platform.dashboard.view', 'platform', 'Viewed platform dashboard', $2, $3)`,
        [platformUserId, uuidv4(), ip ?? null],
      );

      return stats.rows[0];
    });
  }

  async listTenants(platformUserId: string, ip?: string) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `SELECT t.id, t.name, t.slug, t.status, t.created_at,
                sp.code AS plan_code, s.status AS subscription_status,
                (SELECT count(*)::int FROM properties p WHERE p.tenant_id = t.id AND p.deleted_at IS NULL) AS property_count
         FROM tenants t
         LEFT JOIN subscriptions s ON s.tenant_id = t.id AND s.status NOT IN ('CANCELLED', 'EXPIRED')
         LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
         ORDER BY t.created_at DESC`,
      );

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, reason, request_id, ip)
         VALUES ($1, 'platform.tenants.list', 'tenants', 'Listed all organizations', $2, $3)`,
        [platformUserId, uuidv4(), ip ?? null],
      );

      return res.rows;
    });
  }

  async createTenant(
    platformUserId: string,
    dto: CreateTenantDto,
    ip?: string,
  ) {
    const passwordHash = await argon2.hash(dto.ownerPassword, {
      type: argon2.argon2id,
    });

    return this.db.withPlatform(async (client) => {
      const planRes = await client.query<{ id: string }>(
        `SELECT id FROM subscription_plans WHERE code = $1 AND is_active = true`,
        [dto.planCode],
      );
      if (planRes.rows.length === 0) {
        throw new BadRequestException(`Unknown plan code: ${dto.planCode}`);
      }
      const planId = planRes.rows[0].id;

      const tenantRes = await client.query<{ id: string }>(
        `INSERT INTO tenants (name, slug, status)
         VALUES ($1, $2, 'ACTIVE')
         RETURNING id`,
        [dto.name, dto.slug],
      );
      const tenantId = tenantRes.rows[0].id;

      await client.query(`INSERT INTO tenant_settings (tenant_id) VALUES ($1)`, [
        tenantId,
      ]);

      await client.query(
        `INSERT INTO subscriptions (tenant_id, plan_id, status, starts_at)
         VALUES ($1, $2, $3, now())`,
        [tenantId, planId, dto.subscriptionStatus],
      );

      // Create or reuse owner user
      let ownerUserId: string;
      const existingUser = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE email = $1`,
        [dto.ownerEmail],
      );
      if (existingUser.rows.length > 0) {
        ownerUserId = existingUser.rows[0].id;
      } else {
        const userRes = await client.query<{ id: string }>(
          `INSERT INTO users (email, phone, password_hash, status, email_verified_at)
           VALUES ($1, $2, $3, 'ACTIVE', now())
           RETURNING id`,
          [dto.ownerEmail, dto.ownerPhone ?? null, passwordHash],
        );
        ownerUserId = userRes.rows[0].id;

        await client.query(
          `INSERT INTO user_profiles (user_id, full_name) VALUES ($1, $2)`,
          [ownerUserId, dto.ownerFullName],
        );
      }

      await client.query(
        `INSERT INTO tenant_memberships (tenant_id, user_id, is_owner, status)
         VALUES ($1, $2, true, 'ACTIVE')`,
        [tenantId, ownerUserId],
      );

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, tenant_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, $2, 'platform.tenant.create', 'tenants', $2, $3, $4, $5)`,
        [platformUserId, tenantId, dto.reason, uuidv4(), ip ?? null],
      );

      return {
        tenantId,
        name: dto.name,
        slug: dto.slug,
        ownerUserId,
        planCode: dto.planCode,
      };
    });
  }

  async updateTenantStatus(
    platformUserId: string,
    tenantId: string,
    dto: UpdateTenantStatusDto,
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `UPDATE tenants SET status = $1 WHERE id = $2 RETURNING id, name, slug, status`,
        [dto.status, tenantId],
      );
      if (res.rows.length === 0) {
        throw new NotFoundException('Organization not found');
      }

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, tenant_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, $2, 'platform.tenant.status_update', 'tenants', $2, $3, $4, $5)`,
        [platformUserId, tenantId, dto.reason, uuidv4(), ip ?? null],
      );

      return res.rows[0];
    });
  }

  async listSubscriptionPlans() {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `SELECT sp.id, sp.code, sp.name, sp.monthly_price, sp.currency, sp.is_active,
                coalesce(
                  json_agg(
                    json_build_object(
                      'featureKey', pf.feature_key,
                      'enabled', pf.enabled,
                      'limitValue', pf.limit_value
                    )
                  ) FILTER (WHERE pf.feature_key IS NOT NULL),
                  '[]'
                ) AS features
         FROM subscription_plans sp
         LEFT JOIN plan_features pf ON pf.plan_id = sp.id
         GROUP BY sp.id
         ORDER BY sp.monthly_price NULLS LAST`,
      );
      return res.rows;
    });
  }

  async getAuditLogs(tenantId?: string) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `SELECT id, platform_user_id, tenant_id, action, resource_type, resource_id, reason, request_id, ip, created_at
         FROM platform_audit_logs
         WHERE ($1::uuid IS NULL OR tenant_id = $1)
         ORDER BY created_at DESC
         LIMIT 100`,
        [tenantId ?? null],
      );
      return res.rows;
    });
  }
}
