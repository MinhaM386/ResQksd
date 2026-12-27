import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto, RefreshDto, RegisterDto, StaffDto } from './auth.dto';
import { AuthGuard, AuthRequest, Roles, RolesGuard } from './auth.guard';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth:AuthService) {}
  @Post('register') @Throttle({default:{limit:5,ttl:60000}})
  register(@Body() dto:RegisterDto) { return this.auth.register(dto); }
  @Post('login') @HttpCode(200) @Throttle({default:{limit:5,ttl:60000}})
  login(@Body() dto:LoginDto) { return this.auth.login(dto); }
  @Post('refresh') @HttpCode(200) @Throttle({default:{limit:10,ttl:60000}})
  refresh(@Body() dto:RefreshDto) { return this.auth.refresh(dto.refreshToken); }
  @Post('logout') @HttpCode(204)
  async logout(@Body() dto:RefreshDto):Promise<void> { await this.auth.logout(dto.refreshToken); }
  @Get('me') @ApiBearerAuth() @UseGuards(AuthGuard)
  me(@Req() req:AuthRequest) { return req.user; }
  @Post('staff') @ApiBearerAuth() @UseGuards(AuthGuard,RolesGuard) @Roles('ADMIN')
  staff(@Body() dto:StaffDto,@Req() req:AuthRequest) { return this.auth.createStaff(dto,req.user.id); }
}
