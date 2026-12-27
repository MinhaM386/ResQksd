import { Type } from 'class-transformer';
import { IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
export class ListQuery {
  @ApiPropertyOptional({default:1,minimum:1,maximum:1000000}) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000000) page = 1;
  @ApiPropertyOptional({default:25,minimum:1,maximum:100}) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
  @ApiPropertyOptional({maxLength:100}) @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional({format:'uuid'}) @IsOptional() @IsUUID() talukId?: string;
  @ApiPropertyOptional({format:'uuid'}) @IsOptional() @IsUUID() villageId?: string;
}
export class NearbyQuery {
  @ApiProperty({minimum:-90,maximum:90}) @Type(() => Number) @IsNumber({allowNaN:false,allowInfinity:false}) @IsLatitude() latitude!: number;
  @ApiProperty({minimum:-180,maximum:180}) @Type(() => Number) @IsNumber({allowNaN:false,allowInfinity:false}) @IsLongitude() longitude!: number;
  @ApiProperty({minimum:1,maximum:50000}) @Type(() => Number) @IsNumber({allowNaN:false,allowInfinity:false}) @Min(1) @Max(50000) radiusMeters!: number;
  @ApiPropertyOptional({default:25,minimum:1,maximum:100}) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit=25;
}
