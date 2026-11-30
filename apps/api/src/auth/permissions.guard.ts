import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthUser } from './auth-user';
import { hasPermission, Permission } from './permissions';
import { PERMISSIONS_KEY } from './permissions.decorator';

type PermissionRule = {
  permissions: Permission[];
  mode: 'all' | 'any';
};

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const rule = this.reflector.getAllAndOverride<PermissionRule>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!rule?.permissions?.length) return true;

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = request.user;
    if (!user) throw new ForbiddenException('Нет доступа к этой функции');

    const ok =
      rule.mode === 'any'
        ? rule.permissions.some((permission) => hasPermission(user, permission))
        : rule.permissions.every((permission) => hasPermission(user, permission));

    if (!ok) throw new ForbiddenException('Нет доступа к этой функции');
    return true;
  }
}
