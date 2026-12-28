import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthUser } from '../decorators/current-user.decorator';
import { ROOT_ONLY_KEY } from '../decorators/root-only.decorator';

@Injectable()
export class RootOwnerGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isRootOnly = this.reflector.getAllAndOverride<boolean>(
      ROOT_ONLY_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!isRootOnly) return true;

    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthUser | undefined;
    if (!user?.isPlatformUser || !user.platformUserId) {
      throw new ForbiddenException(
        'Platform Root Owner privileges required for this endpoint',
      );
    }
    return true;
  }
}
