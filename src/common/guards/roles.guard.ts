import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { ROLES_METADATA_KEY } from '../decorators/roles.decorator';
import { UserRole } from '../enums/user-role.enum';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate = (context: ExecutionContext): boolean => {
    try {
      const allowedRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_METADATA_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);

      const req = context.switchToHttp().getRequest<Request>();
      const role = String(req.headers['x-user-role'] || '').toUpperCase();
      const userId = String(req.headers['x-user-id'] || '');

      if (!role || !userId) {
        throw new UnauthorizedException('x-user-role / x-user-id 헤더가 필요합니다.');
      }
      if (!(Object.values(UserRole) as string[]).includes(role)) {
        throw new UnauthorizedException(`알 수 없는 역할입니다: ${role}`);
      }

      (req as Request & { user?: { id: string; role: UserRole } }).user = {
        id: userId,
        role: role as UserRole,
      };

      if (!allowedRoles || allowedRoles.length === 0) {
        return true;
      }
      if (!allowedRoles.includes(role as UserRole)) {
        throw new ForbiddenException(`해당 작업은 ${allowedRoles.join(', ')} 역할만 수행할 수 있습니다.`);
      }
      return true;
    } catch (err) {
      if (err instanceof UnauthorizedException || err instanceof ForbiddenException) {
        throw err;
      }
      throw new ForbiddenException((err as Error).message);
    }
  };
}
