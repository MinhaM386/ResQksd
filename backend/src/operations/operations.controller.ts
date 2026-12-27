import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard, AuthRequest, Roles, RolesGuard } from '../auth/auth.guard';
import { ROLES } from '../auth/auth.dto';
import { AssignmentStatusDto, AvailabilityDto, CampCapacityDto, CampRequestDto, CampStatusDto, ClassifyIncidentDto, CreateIncidentDto, DispatchDto, FieldReportDto, IncidentListDto, IncidentTransitionDto, ReasonDto, ResourceListDto, UnitAvailabilityDto, VerifyIncidentDto } from './operations.dto';
import { OperationsService } from './operations.service';

const responders=['ADMIN','DEOC_COORDINATOR','FIRE_RESCUE','POLICE','HEALTH','LOCAL_AUTHORITY'];
const coordinators=['ADMIN','DEOC_COORDINATOR'];
@ApiTags('operations') @ApiBearerAuth() @UseGuards(AuthGuard,RolesGuard)
@Controller()
export class OperationsController {
  constructor(private readonly ops:OperationsService) {}
  @Get('incident-categories') @Roles(...ROLES) categories() { return this.ops.categories(); }
  @Post('incidents') @Roles(...ROLES) create(@Req() r:AuthRequest,@Body() d:CreateIncidentDto) { return this.ops.createIncident(r.user,d); }
  @Get('incidents') @Roles(...ROLES) list(@Req() r:AuthRequest,@Query() q:IncidentListDto) { return this.ops.incidents(r.user,q); }
  @Get('incidents/:id') @Roles(...ROLES) detail(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string) { return this.ops.incident(r.user,id); }
  @Get('incidents/:id/history') @Roles(...ROLES) history(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string) { return this.ops.history(r.user,id); }
  @Patch('incidents/:id/verification') @Roles(...coordinators) verify(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() d:VerifyIncidentDto) { return this.ops.verify(r.user,id,d.verificationStatus); }
  @Patch('incidents/:id/classification') @Roles(...coordinators) classify(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() d:ClassifyIncidentDto) { return this.ops.classify(r.user,id,d.categoryId,d.severity); }
  @Patch('incidents/:id/status') @Roles(...coordinators) status(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() d:IncidentTransitionDto) { return this.ops.transition(r.user,id,d.status,d.note); }
  @Post('incidents/:id/escalations') @Roles(...coordinators) escalate(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() d:ReasonDto) { return this.ops.escalate(r.user,id,d.reason); }
  @Get('escalations') @Roles(...coordinators,'DISTRICT_COLLECTOR') escalations(@Req() r:AuthRequest) { return this.ops.escalations(r.user); }
  @Get('resources/stock') @Roles(...responders,'DISTRICT_COLLECTOR') stocks(@Req() r:AuthRequest,@Query() q:ResourceListDto) { return this.ops.stocks(r.user,q); }
  @Get('resources/units') @Roles(...responders,'DISTRICT_COLLECTOR') units(@Req() r:AuthRequest,@Query() q:ResourceListDto) { return this.ops.units(r.user,q); }
  @Post('resources/stock/:id/availability') @Roles(...responders) stock(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() d:AvailabilityDto) { return this.ops.recordStockAvailability(r.user,id,d); }
  @Post('resources/vehicles/:id/availability') @Roles(...responders) vehicle(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() d:UnitAvailabilityDto) { return this.ops.unitAvailability(r.user,'vehicle',id,d.status); }
  @Post('resources/boats/:id/availability') @Roles(...responders) boat(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() d:UnitAvailabilityDto) { return this.ops.unitAvailability(r.user,'boat',id,d.status); }
  @Post('dispatches') @Roles(...coordinators) dispatch(@Req() r:AuthRequest,@Body() d:DispatchDto) { return this.ops.dispatch(r.user,d); }
  @Get('assignments') @Roles(...responders,'DISTRICT_COLLECTOR') assignments(@Req() r:AuthRequest) { return this.ops.assignments(r.user); }
  @Post('assignments/:id/accept') @Roles(...responders) accept(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string) { return this.ops.accept(r.user,id); }
  @Patch('assignments/:id/status') @Roles(...responders) assignmentStatus(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() d:AssignmentStatusDto) { return this.ops.assignmentStatus(r.user,id,d.status); }
  @Post('assignments/:id/field-reports') @Roles(...responders) field(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() d:FieldReportDto) { return this.ops.fieldReport(r.user,id,d.body); }
  @Get('assignments/:id/field-reports') @Roles(...responders,'DISTRICT_COLLECTOR') fields(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string) { return this.ops.fieldReports(r.user,id); }
  @Post('relief-camps/:id/status') @Roles(...coordinators) campStatus(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() d:CampStatusDto) { return this.ops.campStatus(r.user,id,d); }
  @Get('relief-camps/:id/status') @Roles(...ROLES) currentCamp(@Param('id',ParseUUIDPipe) id:string) { return this.ops.currentCamp(id); }
  @Patch('relief-camps/:id/capacity') @Roles(...coordinators) capacity(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() d:CampCapacityDto) { return this.ops.campCapacity(r.user,id,d.capacityPeople); }
  @Post('relief-camps/:id/resource-requests') @Roles(...coordinators) campRequest(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() d:CampRequestDto) { return this.ops.campRequest(r.user,id,d); }
  @Get('dashboard') @Roles(...ROLES) dashboard(@Req() r:AuthRequest) { return this.ops.dashboard(r.user); }
}
