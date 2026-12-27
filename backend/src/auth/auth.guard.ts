import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { AuthService } from './auth.service';

export const Roles = (...roles: string[]) => SetMetadata('roles',roles);
export type AuthRequest = Request & { user: {id:string;roles:string[]} };
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth:AuthService) {}
  async canActivate(context:ExecutionContext):Promise<boolean> {
    const request=context.switchToHttp().getRequest<AuthRequest>();
    const token=/^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new UnauthorizedException('Bearer token required');
    request.user=await this.auth.authenticate(token);
    return true;
  }
}
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector:Reflector) {}
  canActivate(context:ExecutionContext):boolean {
    const roles=this.reflector.getAllAndOverride<string[]>('roles',[context.getHandler(),context.getClass()]) ?? [];
    if (!roles.length) return true;
    const user=context.switchToHttp().getRequest<AuthRequest>().user;
    if (!user || !roles.some(role=>user.roles.includes(role))) throw new ForbiddenException();
    return true;
  }
}
