import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthGuard, RolesGuard } from '../auth/auth.guard';
import { AuthService } from '../auth/auth.service';
import { CommunicationsService } from '../communications/communications.service';
import { DatabaseModule } from '../database';
import { OperationsService } from '../operations/operations.service';
import { RoutingModule } from '../routing/routing.module';
import { RecommendationsController } from './recommendations.controller';
import { RecommendationsService } from './recommendations.service';

@Module({imports:[DatabaseModule,JwtModule.register({}),RoutingModule],controllers:[RecommendationsController],providers:[RecommendationsService,OperationsService,CommunicationsService,AuthService,AuthGuard,RolesGuard]})
export class RecommendationsModule {}
