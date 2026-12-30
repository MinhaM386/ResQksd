import { Controller, Get, Param, ParseUUIDPipe, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard, AuthRequest, Roles, RolesGuard } from '../auth/auth.guard';
import { RecommendationsService } from './recommendations.service';

@ApiTags('recommendations') @ApiBearerAuth() @UseGuards(AuthGuard,RolesGuard)
@Roles('ADMIN','DEOC_COORDINATOR','DISTRICT_COLLECTOR','FIRE_RESCUE','POLICE','HEALTH','LOCAL_AUTHORITY')
@Controller('incidents')
export class RecommendationsController {
  constructor(private readonly recommendations:RecommendationsService) {}
  @Get(':id/recommendations') list(@Req() request:AuthRequest,@Param('id',ParseUUIDPipe) id:string) {
    return this.recommendations.forIncident(request.user,id);
  }
}
