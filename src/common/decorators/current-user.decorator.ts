import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface AuthUser {
  userId: string;
  email: string | null;
  phone: string | null;
  isPlatformUser: boolean;
  platformUserId?: string;
  isRoot?: boolean;
}

export interface TenantContext {
  tenantId: string;
  membershipId: string;
  isOwner: boolean;
  permissions: string[];
  /** Empty array when unrestricted (owner or tenant-wide role) */
  propertyIds: string[] | null;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);

export const CurrentTenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): TenantContext => {
    const request = ctx.switchToHttp().getRequest();
    return request.tenantContext;
  },
);
