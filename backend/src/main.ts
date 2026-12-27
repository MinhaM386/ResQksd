import 'reflect-metadata';
import { LoggerService, ValidationPipe, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { readConfig } from './config';
import { ApiExceptionFilter, ResponseEnvelope } from './common';

class JsonLogger implements LoggerService {
  private write(level:string,message:unknown,context?:string) { console.log(JSON.stringify({time:new Date().toISOString(),level,message:String(message),context})); }
  log(message:unknown,context?:string) { this.write('info',message,context); }
  error(message:unknown,_stack?:string,context?:string) { this.write('error',message,context); }
  warn(message:unknown,context?:string) { this.write('warn',message,context); }
}
async function bootstrap() {
  const config=readConfig();
  const app=await NestFactory.create<NestExpressApplication>(AppModule,{logger:new JsonLogger()});
  if (config.TRUST_PROXY === 'true') app.set('trust proxy',1);
  app.use(helmet());
  app.enableCors({origin:config.CORS_ORIGINS.split(',').map(s=>s.trim()),credentials:false});
  app.setGlobalPrefix('api');
  app.enableVersioning({type:VersioningType.URI,defaultVersion:'1'});
  app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true}));
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalInterceptors(new ResponseEnvelope());
  const document=SwaggerModule.createDocument(app,new DocumentBuilder().setTitle('ResQksd API').setVersion('1').addBearerAuth().build());
  SwaggerModule.setup('api/docs',app,document);
  app.enableShutdownHooks();
  await app.listen(config.PORT,config.HOST);
}
void bootstrap().catch(() => { console.error(JSON.stringify({level:'error',message:'Backend startup failed; check configuration and database connectivity'})); process.exitCode=1; });
