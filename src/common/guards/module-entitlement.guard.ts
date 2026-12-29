import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TenantContext } from '../decorators/current-user.decorator';
import { REQUIRED_MODULE_KEY } from '../decorators/module.decorator';
import { DatabaseService } from '../../database/database.service';

@Injectable()
export class ModuleEntitlementGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const moduleKey = this.reflector.getAllAndOverride<string>(
      REQUIRED_MODULE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!moduleKey) return true;

    const request = context.switchToHttp().getRequest();
    const tenant = request.tenantContext as TenantContext | undefined;
    if (!tenant) return true;

    const enabled = await this.db.withTenant<boolean>(
      tenant.tenantId,
      async (client) => {
        const res = await client.query<{ settings: Record<string, unknown> }>(
          `SELECT settings FROM tenant_settings WHERE tenant_id = $1`,
          [tenant.tenantId],
        );
        const modules = res.rows[0]?.settings?.enabledModules as
          | Record<string, boolean>
          | undefined;
        if (!modules || !(moduleKey in modules)) return true;
        return modules[moduleKey] !== false;
      },
    );

    if (!enabled) {
      throw new ForbiddenException(
        `Module '${moduleKey}' is disabled for this organization`,
      );
    }
    return true;
  }
}
