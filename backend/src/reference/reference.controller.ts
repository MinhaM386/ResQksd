import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard, Roles, RolesGuard } from '../auth/auth.guard';
import { ROLES } from '../auth/auth.dto';
import { ListQuery, NearbyQuery } from './reference.dto';
import { ReferenceService } from './reference.service';

@ApiTags('reference') @ApiBearerAuth() @UseGuards(AuthGuard,RolesGuard) @Roles(...ROLES)
@Controller('reference')
export class ReferenceController {
  constructor(private readonly service:ReferenceService) {}
  @Get('facilities-nearby') nearby(@Query() q:NearbyQuery) { return this.service.nearby(q); }
  @Get(':kind') list(@Param('kind') kind:string,@Query() q:ListQuery) { return this.service.list(kind,q); }
  @Get(':kind/:id') detail(@Param('kind') kind:string,@Param('id',ParseUUIDPipe) id:string) { return this.service.detail(kind,id); }
}
