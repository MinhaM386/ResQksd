import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthGuard, RolesGuard } from '../auth/auth.guard';
import { AuthService } from '../auth/auth.service';
import { CommunicationsService } from '../communications/communications.service';
import { DatabaseModule } from '../database';
import { OperationsService } from '../operations/operations.service';
import { RoutingController } from './routing.controller';
import { RoutingService } from './routing.service';

@Module({imports:[DatabaseModule,JwtModule.register({})],controllers:[RoutingController],providers:[RoutingService,OperationsService,CommunicationsService,AuthService,AuthGuard,RolesGuard],exports:[RoutingService]})
export class RoutingModule {}
