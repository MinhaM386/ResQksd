import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsLatitude, IsLongitude, IsNumber, IsObject, IsOptional, IsUUID, ValidateNested } from 'class-validator';

export class DestinationCoordinates {
  @IsNumber({allowNaN:false,allowInfinity:false}) @IsLatitude() latitude!:number;
  @IsNumber({allowNaN:false,allowInfinity:false}) @IsLongitude() longitude!:number;
}
export class RouteQueryDto {
  @IsUUID() facilityId!:string;
  @IsOptional() @IsUUID() incidentId?:string;
  @IsOptional() @IsObject() @ValidateNested() @Type(()=>DestinationCoordinates) destination?:DestinationCoordinates;
}
export class MatrixQueryDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique() @IsUUID(undefined,{each:true}) facilityIds!:string[];
  @IsOptional() @IsUUID() incidentId?:string;
  @IsOptional() @IsObject() @ValidateNested() @Type(()=>DestinationCoordinates) destination?:DestinationCoordinates;
}
