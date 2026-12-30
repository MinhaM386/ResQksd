import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import { Database, DatabaseModule } from './database';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { AuthGuard, RolesGuard } from './auth/auth.guard';
import { ReferenceController } from './reference/reference.controller';
import { ReferenceService } from './reference/reference.service';
import { OperationsController } from './operations/operations.controller';
import { OperationsService } from './operations/operations.service';
import { CommunicationsController } from './communications/communications.controller';
import { CommunicationsService } from './communications/communications.service';
import { RoutingModule } from './routing/routing.module';
import { RecommendationsModule } from './recommendations/recommendations.module';

@ApiTags('health') @Controller('health')
export class HealthController {
  constructor(private readonly db:Database) {}
  @Get() live() { return {status:'ok'}; }
  @Get('ready') async ready() {
    try {
      const result=await this.db.query<{roles:string}>(`SELECT (SELECT count(*) FROM ref.role WHERE code=ANY($1::text[])) AS roles,
        (SELECT count(*) FROM iam.local_credential WHERE false), (SELECT count(*) FROM iam.refresh_session WHERE false)`,
      [['CITIZEN','DEOC_COORDINATOR','DISTRICT_COLLECTOR','FIRE_RESCUE','POLICE','HEALTH','LOCAL_AUTHORITY','ADMIN']]);
      if (Number(result.rows[0].roles)!==8) throw new Error('Required application roles missing');
      return {status:'ready'};
    }
    catch { throw new ServiceUnavailableException('Database not ready'); }
  }
}
@Module({
  imports:[DatabaseModule,JwtModule.register({}),RoutingModule,RecommendationsModule,ThrottlerModule.forRoot([{ttl:60000,limit:process.env.NODE_ENV==='test'?600:60}])],
  controllers:[HealthController,AuthController,ReferenceController,OperationsController,CommunicationsController],
  providers:[AuthService,AuthGuard,RolesGuard,ReferenceService,OperationsService,CommunicationsService,{provide:APP_GUARD,useClass:ThrottlerGuard}],
})
export class AppModule {}
