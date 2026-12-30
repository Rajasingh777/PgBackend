import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { v4 as uuidv4 } from 'uuid';
import { DatabaseService } from '../../database/database.service';
import {
  BootstrapRootDto,
  CreatePlatformUserDto,
  CreateSubscriptionInvoiceDto,
  CreateTenantDto,
  RecordSubscriptionPaymentDto,
  SetPlanFeaturesDto,
  UpdatePlatformSettingDto,
  UpdatePlatformUserStatusDto,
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
           (SELECT count(*)::int FROM residents WHERE deleted_at IS NULL) AS total_residents,
           (SELECT coalesce(sum(amount), 0)::numeric(12,2) FROM subscription_payments WHERE status = 'SUCCESS') AS total_subscription_revenue`,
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

      let ownerUserId: string;
      const existingUser = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE email = $1`,
        [dto.ownerEmail],
      );
      if (existingUser.rows.length > 0) {
        ownerUserId = existingUser.rows[0].id;
        // SRS 2.2 Restriction: Root Platform Owner cannot be assigned to ordinary PG operations
        const isPlat = await client.query(
          `SELECT id FROM platform_users WHERE user_id = $1`,
          [ownerUserId],
        );
        if (isPlat.rows.length > 0) {
          throw new ForbiddenException(
            'Platform user cannot be assigned as an organization owner or employee',
          );
        }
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

  async setPlanFeatures(
    platformUserId: string,
    planId: string,
    dto: SetPlanFeaturesDto,
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      const planRes = await client.query(
        `SELECT id FROM subscription_plans WHERE id = $1`,
        [planId],
      );
      if (planRes.rows.length === 0) {
        throw new NotFoundException('Subscription plan not found');
      }

      for (const f of dto.features) {
        await client.query(
          `INSERT INTO plan_features (plan_id, feature_key, enabled, limit_value)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (plan_id, feature_key) DO UPDATE
             SET enabled = EXCLUDED.enabled, limit_value = EXCLUDED.limit_value`,
          [planId, f.featureKey, f.enabled, f.limitValue ?? null],
        );
      }

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, 'platform.plan_features.update', 'subscription_plans', $2, $3, $4, $5)`,
        [platformUserId, planId, dto.reason, uuidv4(), ip ?? null],
      );

      return { planId, features: dto.features };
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

  async createSubscriptionInvoice(
    platformUserId: string,
    dto: CreateSubscriptionInvoiceDto,
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `INSERT INTO subscription_invoices (tenant_id, subscription_id, invoice_no, period_start, period_end, amount, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'ISSUED')
         RETURNING *`,
        [
          dto.tenantId,
          dto.subscriptionId,
          dto.invoiceNo,
          dto.periodStart,
          dto.periodEnd,
          dto.amount.toFixed(2),
        ],
      );

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, tenant_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, $2, 'platform.subscription_invoice.create', 'subscription_invoices', $3, $4, $5, $6)`,
        [
          platformUserId,
          dto.tenantId,
          res.rows[0].id,
          dto.reason,
          uuidv4(),
          ip ?? null,
        ],
      );

      return res.rows[0];
    });
  }

  async recordSubscriptionPayment(
    platformUserId: string,
    dto: RecordSubscriptionPaymentDto,
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `INSERT INTO subscription_payments (tenant_id, subscription_invoice_id, gateway, gateway_payment_id, amount, status)
         VALUES ($1, $2, $3, $4, $5, 'SUCCESS')
         RETURNING *`,
        [
          dto.tenantId,
          dto.subscriptionInvoiceId,
          dto.gateway,
          dto.gatewayPaymentId,
          dto.amount.toFixed(2),
        ],
      );

      await client.query(
        `UPDATE subscription_invoices SET status = 'PAID' WHERE id = $1`,
        [dto.subscriptionInvoiceId],
      );

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, tenant_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, $2, 'platform.subscription_payment.record', 'subscription_payments', $3, $4, $5, $6)`,
        [
          platformUserId,
          dto.tenantId,
          res.rows[0].id,
          dto.reason,
          uuidv4(),
          ip ?? null,
        ],
      );

      return res.rows[0];
    });
  }

  async listPlatformUsers() {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `SELECT pu.id, pu.user_id, pu.is_root, pu.status, pu.created_at,
                u.email, up.full_name,
                coalesce(array_agg(pr.name) FILTER (WHERE pr.name IS NOT NULL), '{}') AS roles
         FROM platform_users pu
         JOIN users u ON u.id = pu.user_id
         LEFT JOIN user_profiles up ON up.user_id = pu.user_id
         LEFT JOIN platform_user_roles pur ON pur.platform_user_id = pu.id
         LEFT JOIN platform_roles pr ON pr.id = pur.role_id
         WHERE pu.is_root = false
         GROUP BY pu.id, u.email, up.full_name
         ORDER BY pu.created_at ASC`,
      );
      return res.rows;
    });
  }

  async createPlatformUser(
    platformUserId: string,
    dto: CreatePlatformUserDto,
    ip?: string,
  ) {
    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    return this.db.withPlatform(async (client) => {
      const existing = await client.query(
        `SELECT id FROM users WHERE email = $1`,
        [dto.email],
      );
      if (existing.rows.length > 0) {
        throw new ConflictException('Email already registered');
      }

      const uRes = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, status, email_verified_at)
         VALUES ($1, $2, 'ACTIVE', now()) RETURNING id`,
        [dto.email, passwordHash],
      );
      const userId = uRes.rows[0].id;

      await client.query(
        `INSERT INTO user_profiles (user_id, full_name) VALUES ($1, $2)`,
        [userId, dto.fullName],
      );

      const puRes = await client.query<{ id: string }>(
        `INSERT INTO platform_users (user_id, is_root, status)
         VALUES ($1, false, 'ACTIVE') RETURNING id`,
        [userId],
      );
      const newPuId = puRes.rows[0].id;

      if (dto.roleName) {
        let rRes = await client.query<{ id: string }>(
          `SELECT id FROM platform_roles WHERE name = $1`,
          [dto.roleName],
        );
        if (rRes.rows.length === 0) {
          rRes = await client.query<{ id: string }>(
            `INSERT INTO platform_roles (name) VALUES ($1) RETURNING id`,
            [dto.roleName],
          );
        }
        await client.query(
          `INSERT INTO platform_user_roles (platform_user_id, role_id) VALUES ($1, $2)`,
          [newPuId, rRes.rows[0].id],
        );
      }

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, 'platform.user.create', 'platform_users', $2, $3, $4, $5)`,
        [platformUserId, newPuId, dto.reason, uuidv4(), ip ?? null],
      );

      return { platformUserId: newPuId, userId, email: dto.email, isRoot: false };
    });
  }

  async updatePlatformUserStatus(
    platformUserId: string,
    targetId: string,
    dto: UpdatePlatformUserStatusDto,
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      const target = await client.query<{ is_root: boolean }>(
        `SELECT is_root FROM platform_users WHERE id = $1`,
        [targetId],
      );
      if (target.rows.length === 0) {
        throw new NotFoundException('Platform user not found');
      }
      if (target.rows[0].is_root) {
        throw new ForbiddenException(
          'Root Platform Owner cannot be modified via this API',
        );
      }

      const res = await client.query(
        `UPDATE platform_users SET status = $1 WHERE id = $2 RETURNING *`,
        [dto.status, targetId],
      );

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, 'platform.user.status_update', 'platform_users', $2, $3, $4, $5)`,
        [platformUserId, targetId, dto.reason, uuidv4(), ip ?? null],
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

  // ---- Platform Roles & Permissions ----
  async seedPlatformPermissions() {
    const defaults = [
      'platform.dashboard.view',
      'platform.tenants.view',
      'platform.tenants.manage',
      'platform.tenants.modules',
      'platform.subscriptions.view',
      'platform.subscriptions.manage',
      'platform.plans.manage',
      'platform.users.view',
      'platform.users.manage',
      'platform.roles.manage',
      'platform.settings.manage',
      'platform.audit.view',
    ];
    return this.db.withPlatform(async (client) => {
      for (const key of defaults) {
        await client.query(
          `INSERT INTO platform_permissions (permission_key) VALUES ($1)
           ON CONFLICT (permission_key) DO NOTHING`,
          [key],
        );
      }
      const res = await client.query(
        `SELECT id, permission_key FROM platform_permissions ORDER BY permission_key`,
      );
      return res.rows;
    });
  }

  async listPlatformPermissions() {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `SELECT id, permission_key FROM platform_permissions ORDER BY permission_key`,
      );
      return res.rows;
    });
  }

  async createPlatformPermission(
    platformUserId: string,
    permissionKey: string,
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `INSERT INTO platform_permissions (permission_key) VALUES ($1)
         ON CONFLICT (permission_key) DO UPDATE SET permission_key = EXCLUDED.permission_key
         RETURNING *`,
        [permissionKey],
      );
      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, 'platform.permission.create', 'platform_permissions', $2, 'Created platform permission', $3, $4)`,
        [platformUserId, res.rows[0].id, uuidv4(), ip ?? null],
      );
      return res.rows[0];
    });
  }

  async listPlatformRoles() {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `SELECT pr.id, pr.name,
                coalesce(array_agg(pp.permission_key) FILTER (WHERE pp.permission_key IS NOT NULL), '{}') AS permissions
         FROM platform_roles pr
         LEFT JOIN platform_role_permissions prp ON prp.role_id = pr.id
         LEFT JOIN platform_permissions pp ON pp.id = prp.permission_id
         GROUP BY pr.id
         ORDER BY pr.name`,
      );
      return res.rows;
    });
  }

  async createPlatformRole(
    platformUserId: string,
    name: string,
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `INSERT INTO platform_roles (name) VALUES ($1) RETURNING *`,
        [name],
      );
      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, 'platform.role.create', 'platform_roles', $2, 'Created platform role', $3, $4)`,
        [platformUserId, res.rows[0].id, uuidv4(), ip ?? null],
      );
      return res.rows[0];
    });
  }

  async setPlatformRolePermissions(
    platformUserId: string,
    roleId: string,
    permissionKeys: string[],
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      const roleRes = await client.query(
        `SELECT id FROM platform_roles WHERE id = $1`,
        [roleId],
      );
      if (roleRes.rows.length === 0) {
        throw new NotFoundException('Platform role not found');
      }

      await client.query(
        `DELETE FROM platform_role_permissions WHERE role_id = $1`,
        [roleId],
      );

      for (const key of permissionKeys) {
        let pRes = await client.query<{ id: string }>(
          `SELECT id FROM platform_permissions WHERE permission_key = $1`,
          [key],
        );
        if (pRes.rows.length === 0) {
          pRes = await client.query<{ id: string }>(
            `INSERT INTO platform_permissions (permission_key) VALUES ($1) RETURNING id`,
            [key],
          );
        }
        await client.query(
          `INSERT INTO platform_role_permissions (role_id, permission_id) VALUES ($1, $2)`,
          [roleId, pRes.rows[0].id],
        );
      }

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, 'platform.role.permissions_update', 'platform_roles', $2, 'Updated platform role permissions', $3, $4)`,
        [platformUserId, roleId, uuidv4(), ip ?? null],
      );

      return { roleId, permissions: permissionKeys };
    });
  }

  async assignPlatformUserRole(
    platformUserId: string,
    targetPlatformUserId: string,
    roleId: string,
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      await client.query(
        `INSERT INTO platform_user_roles (platform_user_id, role_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [targetPlatformUserId, roleId],
      );
      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, 'platform.user_role.assign', 'platform_users', $2, 'Assigned platform role', $3, $4)`,
        [platformUserId, targetPlatformUserId, uuidv4(), ip ?? null],
      );
      return { platformUserId: targetPlatformUserId, roleId };
    });
  }

  async getTenantModules(tenantId: string) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query<{ settings: Record<string, unknown> }>(
        `SELECT settings FROM tenant_settings WHERE tenant_id = $1`,
        [tenantId],
      );
      if (res.rows.length === 0) {
        throw new NotFoundException('Organization settings not found');
      }
      return (
        (res.rows[0].settings?.enabledModules as Record<string, boolean>) ?? {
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
        }
      );
    });
  }

  async updateTenantModules(
    platformUserId: string,
    tenantId: string,
    modules: Record<string, boolean>,
    reason: string,
    ip?: string,
  ) {
    return this.db.withPlatform(async (client) => {
      const res = await client.query(
        `UPDATE tenant_settings
         SET settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{enabledModules}', $2::jsonb, true)
         WHERE tenant_id = $1
         RETURNING tenant_id, settings`,
        [tenantId, JSON.stringify(modules)],
      );
      if (res.rows.length === 0) {
        throw new NotFoundException('Organization not found');
      }

      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, tenant_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, $2, 'platform.tenant_modules.update', 'tenant_settings', $2, $3, $4, $5)`,
        [platformUserId, tenantId, reason, uuidv4(), ip ?? null],
      );

      return { tenantId, enabledModules: modules };
    });
  }

  async resetAnyUserPassword(
    platformUserId: string,
    targetUserId: string,
    newPassword: string,
    confirmNewPassword: string,
    reason?: string,
    ip?: string,
  ) {
    if (newPassword !== confirmNewPassword) {
      throw new BadRequestException('New password and confirm password do not match');
    }

    await this.db.withPlatform(async (client) => {
      const rootCheck = await client.query<{ is_root: boolean }>(
        `SELECT is_root FROM platform_users WHERE user_id = $1`,
        [targetUserId],
      );
      if (rootCheck.rows[0]?.is_root) {
        throw new ForbiddenException(
          'Root Platform Owner password cannot be reset via this API',
        );
      }
    });

    const passwordHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
    });

    await this.db.withAuth(async (client) => {
      const res = await client.query(
        `UPDATE users
         SET password_hash = $2, failed_login_count = 0, locked_until = NULL
         WHERE id = $1 RETURNING id`,
        [targetUserId, passwordHash],
      );
      if (res.rows.length === 0) {
        throw new NotFoundException('User not found');
      }
      await client.query(
        `UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
        [targetUserId],
      );
    });

    await this.db.withPlatform(async (client) => {
      await client.query(
        `INSERT INTO platform_audit_logs (platform_user_id, action, resource_type, resource_id, reason, request_id, ip)
         VALUES ($1, 'platform.user.password_reset', 'users', $2, $3, $4, $5)`,
        [
          platformUserId,
          targetUserId,
          reason?.trim() || 'Password reset by Root Admin',
          uuidv4(),
          ip ?? null,
        ],
      );
    });

    return { reset: true, userId: targetUserId };
  }

  async getSystemHealth(
    routes: Array<{ method: string; path: string }>,
  ) {
    const moduleChecks: Array<{
      module: string;
      prefixes: string[];
      probeSql: string;
    }> = [
      { module: 'auth', prefixes: ['/api/v1/auth'], probeSql: 'SELECT 1 FROM users LIMIT 1' },
      { module: 'platform', prefixes: ['/api/v1/platform'], probeSql: 'SELECT 1 FROM platform_users LIMIT 1' },
      { module: 'tenants', prefixes: ['/api/v1/tenant'], probeSql: 'SELECT 1 FROM tenants LIMIT 1' },
      { module: 'roles', prefixes: ['/api/v1/roles', '/api/v1/permissions', '/api/v1/designations'], probeSql: 'SELECT 1 FROM roles LIMIT 1' },
      { module: 'properties', prefixes: ['/api/v1/properties'], probeSql: 'SELECT 1 FROM properties LIMIT 1' },
      { module: 'residents', prefixes: ['/api/v1/residents', '/api/v1/bookings', '/api/v1/allocations'], probeSql: 'SELECT 1 FROM residents LIMIT 1' },
      { module: 'finance', prefixes: ['/api/v1/finance'], probeSql: 'SELECT 1 FROM invoices LIMIT 1' },
      { module: 'expenses', prefixes: ['/api/v1/expenses'], probeSql: 'SELECT 1 FROM expenses LIMIT 1' },
      { module: 'operations', prefixes: ['/api/v1/operations'], probeSql: 'SELECT 1 FROM complaints LIMIT 1' },
      { module: 'approvals', prefixes: ['/api/v1/approvals'], probeSql: 'SELECT 1 FROM approval_workflows LIMIT 1' },
      { module: 'notifications', prefixes: ['/api/v1/notifications'], probeSql: 'SELECT 1 FROM notifications LIMIT 1' },
      { module: 'reports', prefixes: ['/api/v1/reports'], probeSql: 'SELECT 1 FROM announcements LIMIT 1' },
      { module: 'files', prefixes: ['/api/v1/files'], probeSql: 'SELECT 1 FROM attachments LIMIT 1' },
      { module: 'metadata', prefixes: ['/api/v1/metadata'], probeSql: 'SELECT 1' },
    ];

    const results = await this.db.withPlatform(async (client) => {
      const out: Array<{
        module: string;
        status: 'up' | 'down';
        latencyMs: number;
        endpointsCount: number;
        endpoints: Array<{ method: string; path: string; status: 'up' | 'down' }>;
      }> = [];
      for (const chk of moduleChecks) {
        const start = Date.now();
        let status: 'up' | 'down' = 'up';
        try {
          await client.query(chk.probeSql);
        } catch {
          status = 'down';
        }
        const latencyMs = Date.now() - start;
        const matchedRoutes = routes
          .filter((r) => chk.prefixes.some((p) => r.path.startsWith(p)))
          .map((r) => ({ method: r.method, path: r.path, status }));

        out.push({
          module: chk.module,
          status,
          latencyMs,
          endpointsCount: matchedRoutes.length,
          endpoints: matchedRoutes,
        });
      }
      return out;
    });

    const downModules = results.filter((r) => r.status === 'down').map((r) => r.module);
    return {
      overallStatus: downModules.length === 0 ? 'up' : 'degraded',
      checkedAt: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      totalModules: results.length,
      downModulesCount: downModules.length,
      downModules,
      modules: results,
    };
  }
}
