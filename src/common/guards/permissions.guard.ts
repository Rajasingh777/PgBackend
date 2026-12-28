import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TenantContext } from '../decorators/current-user.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest();
    const tenantCtx = request.tenantContext as TenantContext | undefined;
    if (!tenantCtx) {
      throw new ForbiddenException('Tenant context missing');
    }

    if (tenantCtx.isOwner) return true;

    const hasAll = required.every((perm) =>
      tenantCtx.permissions.includes(perm),
    );
    if (!hasAll) {
      throw new ForbiddenException(
        `Missing required permission(s): ${required.join(', ')}`,
      );
    }

    // Property-level scope check when route has :propertyId
    const propertyId = request.params?.propertyId as string | undefined;
    if (
      propertyId &&
      tenantCtx.propertyIds !== null &&
      !tenantCtx.propertyIds.includes(propertyId)
    ) {
      throw new ForbiddenException(
        'You do not have access to this property',
      );
    }

    return true;
  }
}
