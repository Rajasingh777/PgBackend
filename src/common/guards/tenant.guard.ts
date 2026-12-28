import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { v4 as uuidv4, validate as isUuid } from 'uuid';
import { DatabaseService } from '../../database/database.service';
import { AuthUser, TenantContext } from '../decorators/current-user.decorator';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly db: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthUser | undefined;
    if (!user) throw new ForbiddenException('Authentication required');

    const tenantId = request.headers['x-tenant-id'] as string | undefined;
    if (!tenantId || !isUuid(tenantId)) {
      throw new BadRequestException(
        'Valid x-tenant-id header (UUID) is required',
      );
    }

    // ERD & SRS Rule: Root Platform Owner has global access to all organizations with complete audit logging
    if (user.isPlatformUser && user.isRoot && user.platformUserId) {
      const rootCtx = await this.db.withPlatform<TenantContext>(
        async (client) => {
          const tRes = await client.query<{ id: string }>(
            `SELECT id FROM tenants WHERE id = $1`,
            [tenantId],
          );
          if (tRes.rows.length === 0) {
            throw new NotFoundException('Organization not found');
          }

          const puRes = await client.query<{ id: string }>(
            `SELECT id FROM platform_users WHERE id = $1 AND is_root = true AND status = 'ACTIVE'`,
            [user.platformUserId],
          );
          if (puRes.rows.length === 0) {
            throw new ForbiddenException('Root Platform Owner account is not active');
          }

          const reason =
            (request.headers['x-audit-reason'] as string | undefined)?.trim() ||
            `Root Owner accessed ${request.method} ${request.originalUrl}`;

          await client.query(
            `INSERT INTO platform_audit_logs (platform_user_id, tenant_id, action, resource_type, reason, request_id, ip)
             VALUES ($1, $2, $3, 'tenant_api', $4, $5, $6)`,
            [
              user.platformUserId,
              tenantId,
              `${request.method} ${request.route?.path ?? request.path}`.slice(0, 120),
              reason,
              uuidv4(),
              request.ip ?? null,
            ],
          );

          return {
            tenantId,
            membershipId: user.platformUserId!,
            isOwner: true,
            permissions: ['*'],
            propertyIds: null,
          };
        },
      );

      request.tenantContext = rootCtx;
      return true;
    }

    const tenantCtx = await this.db.withTenant<TenantContext | null>(
      tenantId,
      async (client) => {
        const memRes = await client.query<{
          id: string;
          is_owner: boolean;
          status: string;
        }>(
          `SELECT id, is_owner, status
           FROM tenant_memberships
           WHERE tenant_id = $1 AND user_id = $2`,
          [tenantId, user.userId],
        );

        const membership = memRes.rows[0];
        if (!membership || membership.status !== 'ACTIVE') {
          return null;
        }

        if (membership.is_owner) {
          return {
            tenantId,
            membershipId: membership.id,
            isOwner: true,
            permissions: ['*'],
            propertyIds: null,
          };
        }

        const roleRes = await client.query<{
          permission_key: string;
          property_id: string | null;
        }>(
          `SELECT DISTINCT p.permission_key, ura.property_id
           FROM user_role_assignments ura
           JOIN role_permissions rp ON rp.role_id = ura.role_id
           JOIN permissions p ON p.id = rp.permission_id
           WHERE ura.tenant_id = $1 AND ura.membership_id = $2`,
          [tenantId, membership.id],
        );

        const permissions = Array.from(
          new Set(roleRes.rows.map((r) => r.permission_key)),
        );
        const hasTenantWide = roleRes.rows.some((r) => r.property_id === null);
        const propertyIds = hasTenantWide
          ? null
          : Array.from(
              new Set(
                roleRes.rows
                  .map((r) => r.property_id)
                  .filter((id): id is string => id !== null),
              ),
            );

        return {
          tenantId,
          membershipId: membership.id,
          isOwner: false,
          permissions,
          propertyIds,
        };
      },
    );

    if (!tenantCtx) {
      throw new ForbiddenException(
        'User is not an active member of this organization',
      );
    }

    request.tenantContext = tenantCtx;
    return true;
  }
}
