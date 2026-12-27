import { Type } from 'class-transformer';
import { IsIn, IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateIncidentDto {
  @ApiProperty({format:'uuid'}) @IsUUID() categoryId!:string;
  @ApiProperty({minLength:1,maxLength:4000}) @IsString() @Length(1,4000) @Matches(/\S/) description!:string;
  @ApiProperty({enum:['low','moderate','high','critical']}) @IsIn(['low','moderate','high','critical']) severity!:string;
  @ApiProperty({minimum:-90,maximum:90}) @IsNumber({allowNaN:false,allowInfinity:false}) @IsLatitude() latitude!:number;
  @ApiProperty({minimum:-180,maximum:180}) @IsNumber({allowNaN:false,allowInfinity:false}) @IsLongitude() longitude!:number;
}
export class VerifyIncidentDto {
  @ApiProperty({enum:['verified','rejected','needs_information']}) @IsIn(['verified','rejected','needs_information']) verificationStatus!:string;
}
export class ClassifyIncidentDto {
  @ApiProperty({format:'uuid'}) @IsUUID() categoryId!:string;
  @ApiProperty({enum:['low','moderate','high','critical']}) @IsIn(['low','moderate','high','critical']) severity!:string;
}
export class IncidentTransitionDto {
  @ApiProperty({enum:['active','in_progress','resolved','closed','cancelled']}) @IsIn(['active','in_progress','resolved','closed','cancelled']) status!:string;
  @ApiPropertyOptional({maxLength:1000}) @IsOptional() @IsString() @MaxLength(1000) note?:string;
}
export class ReasonDto { @ApiProperty({maxLength:1000}) @IsString() @Length(1,1000) @Matches(/\S/) reason!:string; }
export class AvailabilityDto {
  @ApiProperty({minimum:0}) @IsNumber({allowNaN:false,allowInfinity:false,maxDecimalPlaces:3}) @Min(0) available!:number;
  @ApiProperty({minimum:0}) @IsNumber({allowNaN:false,allowInfinity:false,maxDecimalPlaces:3}) @Min(0) deployed!:number;
  @ApiProperty({minimum:0}) @IsNumber({allowNaN:false,allowInfinity:false,maxDecimalPlaces:3}) @Min(0) damaged!:number;
  @ApiProperty({minimum:0}) @IsNumber({allowNaN:false,allowInfinity:false,maxDecimalPlaces:3}) @Min(0) unavailable!:number;
}
export class UnitAvailabilityDto { @ApiProperty({enum:['available','unavailable','unknown']}) @IsIn(['available','unavailable','unknown']) status!:string; }
export class DispatchDto {
  @ApiProperty({format:'uuid'}) @IsUUID() incidentId!:string;
  @ApiProperty({format:'uuid'}) @IsUUID() departmentId!:string;
  @ApiPropertyOptional({format:'uuid'}) @IsOptional() @IsUUID() vehicleId?:string;
  @ApiPropertyOptional({format:'uuid'}) @IsOptional() @IsUUID() boatId?:string;
  @ApiPropertyOptional({format:'uuid'}) @IsOptional() @IsUUID() resourceStockId?:string;
  @ApiPropertyOptional({minimum:0.001}) @IsOptional() @IsNumber({allowNaN:false,allowInfinity:false,maxDecimalPlaces:3}) @Min(0.001) quantity?:number;
}
export class AssignmentStatusDto { @ApiProperty({enum:['en_route','on_scene','released','cancelled']}) @IsIn(['en_route','on_scene','released','cancelled']) status!:string; }
export class FieldReportDto { @ApiProperty({maxLength:4000}) @IsString() @Length(1,4000) @Matches(/\S/) body!:string; }
export class CampStatusDto {
  @ApiProperty({enum:['planned','open','full','closed','unknown']}) @IsIn(['planned','open','full','closed','unknown']) status!:string;
  @ApiPropertyOptional({minimum:0,nullable:true}) @IsOptional() @IsInt() @Min(0) occupancyPeople?:number;
  @ApiPropertyOptional({maxLength:1000}) @IsOptional() @IsString() @MaxLength(1000) note?:string;
}
export class CampRequestDto {
  @ApiProperty({format:'uuid'}) @IsUUID() resourceDefinitionId!:string;
  @ApiProperty({minimum:0.001}) @IsNumber({allowNaN:false,allowInfinity:false,maxDecimalPlaces:3}) @Min(0.001) quantity!:number;
  @ApiProperty({maxLength:32}) @IsString() @Length(1,32) unitCode!:string;
}
export class CampCapacityDto { @ApiProperty({minimum:0}) @IsInt() @Min(0) capacityPeople!:number; }
export class IncidentListDto {
  @ApiPropertyOptional({default:1,minimum:1}) @IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(1000000) page=1;
  @ApiPropertyOptional({default:25,minimum:1,maximum:100}) @IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(100) limit=25;
}
export class ResourceListDto extends IncidentListDto {
  @ApiPropertyOptional({maxLength:100}) @IsOptional() @IsString() @MaxLength(100) search?:string;
  @ApiPropertyOptional({format:'uuid'}) @IsOptional() @IsUUID() departmentId?:string;
}
