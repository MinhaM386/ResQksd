import { IsEmail, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
export const ROLES = ['CITIZEN','DEOC_COORDINATOR','DISTRICT_COLLECTOR','FIRE_RESCUE','POLICE','HEALTH','LOCAL_AUTHORITY','ADMIN'] as const;
export class LoginDto {
  @ApiProperty({format:'email',maxLength:254}) @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty({format:'password',maxLength:256}) @IsString() @MaxLength(256) password!: string;
}
export class RegisterDto extends LoginDto {
  @ApiProperty({maxLength:150}) @IsString() @Length(1, 150) @Matches(/\S/) displayName!: string;
  @ApiProperty({format:'password',minLength:12,maxLength:256}) @MinLength(12) declare password: string;
}
export class StaffDto extends RegisterDto {
  @ApiProperty({enum:ROLES.filter(r => r !== 'CITIZEN' && r !== 'ADMIN')}) @IsIn(ROLES.filter(r => r !== 'CITIZEN' && r !== 'ADMIN')) role!: string;
  @ApiPropertyOptional({format:'uuid'}) @IsOptional() @IsUUID() departmentId?: string;
}
export class RefreshDto { @ApiProperty() @IsString() @MaxLength(4096) refreshToken!: string; }
