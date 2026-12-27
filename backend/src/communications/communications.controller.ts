import { Body, Controller, Get, MessageEvent, Param, ParseUUIDPipe, Patch, Post, Query, Req, Sse, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiProduces, ApiTags } from '@nestjs/swagger';
import { EMPTY, Observable, catchError, exhaustMap, timer } from 'rxjs';
import { AuthGuard, AuthRequest, Roles, RolesGuard } from '../auth/auth.guard';
import { ROLES } from '../auth/auth.dto';
import { AuthService } from '../auth/auth.service';
import { OperationsService } from '../operations/operations.service';
import { IncidentListDto, ResourceListDto } from '../operations/operations.dto';
import { CommunicationsService } from './communications.service';
import { DepartmentMessageDto } from './communications.dto';

const staff=['ADMIN','DEOC_COORDINATOR','DISTRICT_COLLECTOR','FIRE_RESCUE','POLICE','HEALTH','LOCAL_AUTHORITY'];
@ApiTags('communications') @ApiBearerAuth() @UseGuards(AuthGuard,RolesGuard) @Controller()
export class CommunicationsController {
  constructor(private readonly comms:CommunicationsService,private readonly auth:AuthService,private readonly ops:OperationsService) {}
  @Get('notifications') @Roles(...ROLES) list(@Req() r:AuthRequest) { return this.comms.list(r.user); }
  @Patch('notifications/:id/read') @Roles(...ROLES) read(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string) { return this.comms.markRead(r.user,id); }
  @Sse('notifications/stream') @ApiProduces('text/event-stream') @Roles(...ROLES)
  stream(@Req() request:AuthRequest):Observable<MessageEvent> {
    const token=/^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1] ?? '';
    return timer(0,5000).pipe(exhaustMap(async()=>{
      const actor=await this.auth.authenticate(token);
      if(!actor.roles.some(role=>ROLES.includes(role as typeof ROLES[number]))) throw new Error('Role no longer active');
      return {type:'notification-count',data:{unread:await this.comms.unreadCount(actor.id)}};
    }),catchError(()=>EMPTY));
  }
  @Get('communications/messages') @Roles(...staff) messages(@Req() r:AuthRequest) { return this.comms.messages(r.user); }
  @Post('communications/messages') @Roles(...staff.filter(x=>x!=='DISTRICT_COLLECTOR')) send(@Req() r:AuthRequest,@Body() d:DepartmentMessageDto) { return this.comms.sendMessage(r.user,d); }
  @Get('reports/incidents') @Roles(...ROLES) incidents(@Req() r:AuthRequest,@Query() q:IncidentListDto) { return this.ops.incidents(r.user,q); }
  @Get('reports/deployments') @Roles(...staff) deployments(@Req() r:AuthRequest) { return this.ops.assignments(r.user); }
  @Get('reports/resources') @Roles(...staff) resources(@Req() r:AuthRequest,@Query() q:ResourceListDto) { return this.ops.stocks(r.user,q); }
  @Get('reports/relief') @Roles(...staff) relief() { return this.comms.reliefReport(); }
  @Get('reports/audit') @Roles('ADMIN') audit() { return this.comms.auditHistory(); }
}
