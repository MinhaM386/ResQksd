import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from '../src/auth/auth.guard';

describe('authorization',()=>{
  it('rejects a user without the required role',()=>{
    const reflector={getAllAndOverride:()=>['ADMIN']} as unknown as Reflector;
    const ctx={getHandler:()=>null,getClass:()=>null,switchToHttp:()=>({getRequest:()=>({user:{roles:['CITIZEN']}})})} as unknown as ExecutionContext;
    expect(()=>new RolesGuard(reflector).canActivate(ctx)).toThrow(ForbiddenException);
  });
});
