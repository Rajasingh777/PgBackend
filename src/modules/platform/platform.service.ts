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
  UpdatePlatformSettingDto,
  UpdateSubscriptionStatusDto,
  UpdateTenantStatusDto,
  UpsertSubscriptionPlanDto,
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

  async getTenantDetails(platformUserId: string, tenantId: string, ip?: string) {
    return this.db.withPlatform(async (client) => {
      const tRes = await client.query(
        `SELECT t.*, ts.timezone, ts.currency,
                (SELECT count(*)::int FROM properties p WHERE p.tenant_id = t.id AND p.deleted_at IS NULL) AS property_count,
                (SELECT count(*)::int FROM beds b WHERE b.tenant_id = t.id AND b.status <> 'RETIRED') AS bed_count,
                (SELECT count(*)::int FROM residents r WHERE r.tenant_id = t.id AND r.deleted_at IS NULL) AS resident_count
         FROM tenants t
         LEFT JOIN tenant_settings ts ON ts.tenant_id = t.id
         WHERE t.id = $1`,
        [tenantId],
      );
      if (tRes.rows.length === 0) {
        throw new NotFoundException('Organization not found');
      }

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, tenant_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, $2, 'platform.tenant.view', 'tenants', $2, 'Viewed organization details', $3, $4)`,
        [platformUserId, tenantId, uuidv4(), ip ?? null],
      );

      return tRes.rows[0];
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

  async upsertSubscriptionPlan(
    platformUserId: string,
    dto: UpsertSubscriptionPlanDto,
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `INSERT INTO subscription_plans (code, name, monthly_price, is_active)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (code) DO UPDATE
           SET name = EXCLUDED.name,
               monthly_price = EXCLUDED.monthly_price,
               is_active = EXCLUDED.is_active
         RETURNING *`,
        [dto.code, dto.name, dto.monthlyPrice ?? null, dto.isActive ?? true],
      );

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, 'platform.plan.upsert', 'subscription_plans', $2, $3, $4, $5)`,
        [platformUserId, res.rows[0].id, dto.reason, uuidv4(), ip ?? null],
      );

      return res.rows[0];
    });
  }

  async listSubscriptions(platformUserId: string, ip?: string) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `SELECT s.*, t.name AS tenant_name, t.slug AS tenant_slug, sp.code AS plan_code, sp.name AS plan_name
         FROM subscriptions s
         JOIN tenants t ON t.id = s.tenant_id
         JOIN subscription_plans sp ON sp.id = s.plan_id
         ORDER BY s.created_at DESC`,
      );

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, reason, request_id, ip)
         VALUES ($1, 'platform.subscriptions.list', 'subscriptions', 'Listed all organization subscriptions', $2, $3)`,
        [platformUserId, uuidv4(), ip ?? null],
      );

      return res.rows;
    });
  }

  async updateSubscriptionStatus(
    platformUserId: string,
    subscriptionId: string,
    dto: UpdateSubscriptionStatusDto,
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query<{ id: string; tenant_id: string }>(
        `UPDATE subscriptions SET status = $1 WHERE id = $2 RETURNING *`,
        [dto.status, subscriptionId],
      );
      if (res.rows.length === 0) {
        throw new NotFoundException('Subscription not found');
      }

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, tenant_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, $2, 'platform.subscription.status_update', 'subscriptions', $3, $4, $5, $6)`,
        [
          platformUserId,
          res.rows[0].tenant_id,
          subscriptionId,
          dto.reason,
          uuidv4(),
          ip ?? null,
        ],
      );

      return res.rows[0];
    });
  }

  async getSettings() {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `SELECT key, value, updated_at FROM platform_settings ORDER BY key`,
      );
      return res.rows;
    });
  }

  async updateSetting(
    platformUserId: string,
    dto: UpdatePlatformSettingDto,
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `INSERT INTO platform_settings (key, value)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
         RETURNING key, value, updated_at`,
        [dto.key, JSON.stringify(dto.value)],
      );

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, reason, request_id, ip)
         VALUES ($1, 'platform.settings.update', 'platform_settings', $2, $3, $4)`,
        [platformUserId, dto.reason, uuidv4(), ip ?? null],
      );

      return res.rows[0];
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
