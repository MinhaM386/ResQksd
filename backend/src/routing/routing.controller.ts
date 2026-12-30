import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard, AuthRequest, Roles, RolesGuard } from '../auth/auth.guard';
import { ROLES } from '../auth/auth.dto';
import { MatrixQueryDto, RouteQueryDto } from './routing.dto';
import { RoutingService } from './routing.service';

@ApiTags('routing') @ApiBearerAuth() @UseGuards(AuthGuard,RolesGuard) @Roles(...ROLES)
@Controller('routing')
export class RoutingController {
  constructor(private readonly routing:RoutingService) {}
  @Post('route') route(@Req() request:AuthRequest,@Body() dto:RouteQueryDto) { return this.routing.route(request.user,dto); }
  @Post('matrix') matrix(@Req() request:AuthRequest,@Body() dto:MatrixQueryDto) { return this.routing.matrix(request.user,dto); }
}
