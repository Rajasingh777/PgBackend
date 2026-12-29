import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TenantContext } from '../../common/decorators/current-user.decorator';
import { AuditService } from '../../database/audit.service';
import { DatabaseService } from '../../database/database.service';
import {
  AssignRoleDto,
  CreateRoleDto,
  SetRolePermissionsDto,
} from './dto/roles.dto';

const DEFAULT_PERMISSIONS: Array<[string, string, string]> = [
  ['dashboard.view', 'dashboard', 'View dashboard'],
  ['tenant.profile.view', 'tenant', 'View organization profile'],
  ['tenant.profile.update', 'tenant', 'Update organization profile'],
  ['tenant.settings.view', 'tenant', 'View organization settings'],
  ['tenant.settings.update', 'tenant', 'Update organization settings'],
  ['tenant.subscription.view', 'tenant', 'View organization subscription'],
  ['tenant.members.view', 'tenant', 'View organization members'],
  ['property.view', 'property', 'View properties'],
  ['property.create', 'property', 'Create properties'],
  ['property.update', 'property', 'Update properties'],
  ['property.archive', 'property', 'Archive properties'],
  ['room.view', 'room', 'View rooms and beds'],
  ['room.create', 'room', 'Create buildings, floors, rooms, beds'],
  ['room.update', 'room', 'Update rooms and beds'],
  ['room.assign', 'room', 'Allocate beds to residents'],
  ['room.transfer', 'room', 'Transfer resident bed'],
  ['resident.view', 'resident', 'View residents'],
  ['resident.create', 'resident', 'Create resident'],
  ['resident.update', 'resident', 'Update resident'],
  ['resident.checkout', 'resident', 'Checkout resident'],
  ['fee.view', 'fee', 'View fees and invoices'],
  ['fee.create', 'fee', 'Create fee plans and invoices'],
  ['fee.collect', 'fee', 'Collect payments'],
  ['fee.refund', 'fee', 'Issue refunds'],
  ['fee.approve', 'fee', 'Approve financial adjustments'],
  ['complaint.view', 'complaint', 'View complaints'],
  ['complaint.create', 'complaint', 'Create complaint'],
  ['complaint.assign', 'complaint', 'Assign complaint'],
  ['complaint.resolve', 'complaint', 'Resolve complaint'],
  ['complaint.close', 'complaint', 'Close complaint'],
  ['asset.view', 'asset', 'View assets'],
  ['asset.create', 'asset', 'Create assets'],
  ['asset.update', 'asset', 'Update assets'],
  ['asset.repair', 'asset', 'Manage asset repairs'],
  ['expense.view', 'expense', 'View expenses'],
  ['expense.create', 'expense', 'Record expense'],
  ['expense.approve', 'expense', 'Approve expense'],
  ['expense.export', 'expense', 'Export expense reports'],
  ['role.view', 'role', 'View roles and permissions'],
  ['role.create', 'role', 'Create custom roles'],
  ['role.update', 'role', 'Update role permissions'],
  ['role.assign', 'role', 'Assign roles to members'],
];

@Injectable()
export class RolesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async seedPermissions() {
    return this.db.withPlatform(async (client) => {
      for (const [key, mod, desc] of DEFAULT_PERMISSIONS) {
        await client.query(
          `INSERT INTO permissions (permission_key, module, description)
           VALUES ($1, $2, $3)
           ON CONFLICT (permission_key) DO NOTHING`,
          [key, mod, desc],
        );
      }
      const res = await client.query(
        `SELECT id, permission_key, module, description FROM permissions ORDER BY module, permission_key`,
      );
      return res.rows;
    });
  }

  async listPermissions(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT id, permission_key, module, description FROM permissions ORDER BY module, permission_key`,
      );
      return res.rows;
    });
  }

  async listRoles(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT r.id, r.name, r.is_system_role,
                coalesce(array_agg(p.permission_key) FILTER (WHERE p.permission_key IS NOT NULL), '{}') AS permissions
         FROM roles r
         LEFT JOIN role_permissions rp ON rp.role_id = r.id
         LEFT JOIN permissions p ON p.id = rp.permission_id
         WHERE r.tenant_id = $1
         GROUP BY r.id
         ORDER BY r.name ASC`,
        [tenantId],
      );
      return res.rows;
    });
  }

  async createRole(tenantId: string, dto: CreateRoleDto) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO roles (tenant_id, name) VALUES ($1, $2) RETURNING id, name, is_system_role`,
        [tenantId, dto.name],
      );
      return res.rows[0];
    });
  }

  async renameRole(tenantId: string, roleId: string, name: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `UPDATE roles SET name = $3 WHERE tenant_id = $1 AND id = $2 RETURNING id, name, is_system_role`,
        [tenantId, roleId, name],
      );
      if (res.rows.length === 0) throw new NotFoundException('Role not found');
      return res.rows[0];
    });
  }

  async deleteRole(tenantId: string, roleId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `DELETE FROM roles WHERE tenant_id = $1 AND id = $2 AND is_system_role = false RETURNING id`,
        [tenantId, roleId],
      );
      if (res.rows.length === 0) {
        throw new NotFoundException('Role not found or is a system role');
      }
      return { deleted: true, id: roleId };
    });
  }

  async setRolePermissions(
    tenant: TenantContext,
    roleId: string,
    dto: SetRolePermissionsDto,
  ) {
    // Delegation rule (SRS 3.3): non-owners cannot grant permissions they don't possess
    if (!tenant.isOwner) {
      const unauthorized = dto.permissionKeys.filter(
        (k) => !tenant.permissions.includes(k),
      );
      if (unauthorized.length > 0) {
        throw new ForbiddenException(
          `Cannot delegate permissions you do not possess: ${unauthorized.join(', ')}`,
        );
      }
    }

    return this.db.withTenant(tenant.tenantId, async (client) => {
      const roleRes = await client.query(
        `SELECT id FROM roles WHERE id = $1 AND tenant_id = $2`,
        [roleId, tenant.tenantId],
      );
      if (roleRes.rows.length === 0) {
        throw new NotFoundException('Role not found');
      }

      const permRes = await client.query<{ id: string; permission_key: string }>(
        `SELECT id, permission_key FROM permissions WHERE permission_key = ANY($1::text[])`,
        [dto.permissionKeys],
      );
      if (permRes.rows.length !== dto.permissionKeys.length) {
        throw new BadRequestException('One or more permission keys are invalid');
      }

      await client.query(
        `DELETE FROM role_permissions WHERE tenant_id = $1 AND role_id = $2`,
        [tenant.tenantId, roleId],
      );

      for (const perm of permRes.rows) {
        await client.query(
          `INSERT INTO role_permissions (tenant_id, role_id, permission_id)
           VALUES ($1, $2, $3)`,
          [tenant.tenantId, roleId, perm.id],
        );
      }

      await this.audit.log(client, {
        tenantId: tenant.tenantId,
        action: 'role.permissions.update',
        resourceType: 'roles',
        resourceId: roleId,
        newValues: { permissionKeys: dto.permissionKeys },
      });

      return { roleId, permissions: dto.permissionKeys };
    });
  }

  async assignRole(
    tenant: TenantContext,
    grantedByUserId: string,
    dto: AssignRoleDto,
  ) {
    if (
      !tenant.isOwner &&
      tenant.propertyIds !== null &&
      (!dto.propertyId || !tenant.propertyIds.includes(dto.propertyId))
    ) {
      throw new ForbiddenException(
        'Cannot assign role outside your property scope',
      );
    }

    return this.db.withTenant(tenant.tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO user_role_assignments (tenant_id, membership_id, role_id, property_id, granted_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, membership_id, role_id, property_id, created_at`,
        [
          tenant.tenantId,
          dto.membershipId,
          dto.roleId,
          dto.propertyId ?? null,
          grantedByUserId,
        ],
      );
      await this.audit.log(client, {
        tenantId: tenant.tenantId,
        propertyId: dto.propertyId ?? null,
        actorId: grantedByUserId,
        action: 'role.assign',
        resourceType: 'user_role_assignments',
        resourceId: res.rows[0].id,
        newValues: dto,
      });
      return res.rows[0];
    });
  }

  async listDesignations(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT id, name FROM designations WHERE tenant_id = $1 ORDER BY name`,
        [tenantId],
      );
      return res.rows;
    });
  }

  async createDesignation(tenantId: string, name: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `INSERT INTO designations (tenant_id, name) VALUES ($1, $2) RETURNING id, name`,
        [tenantId, name],
      );
      return res.rows[0];
    });
  }

  async listAssignments(tenantId: string) {
    return this.db.withTenant(tenantId, async (client) => {
      const res = await client.query(
        `SELECT ura.id, ura.membership_id, ura.role_id, ura.property_id, ura.created_at,
                r.name AS role_name, p.name AS property_name, up.full_name, u.email
         FROM user_role_assignments ura
         JOIN roles r ON r.id = ura.role_id
         JOIN tenant_memberships tm ON tm.id = ura.membership_id
         JOIN users u ON u.id = tm.user_id
         LEFT JOIN user_profiles up ON up.user_id = tm.user_id
         LEFT JOIN properties p ON p.id = ura.property_id
         WHERE ura.tenant_id = $1
         ORDER BY ura.created_at DESC`,
        [tenantId],
      );
      return res.rows;
    });
  }
}
