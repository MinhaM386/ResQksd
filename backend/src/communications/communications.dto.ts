import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID, Length, Matches } from 'class-validator';
export class DepartmentMessageDto {
  @ApiProperty({format:'uuid'}) @IsUUID() senderDepartmentId!:string;
  @ApiProperty({format:'uuid'}) @IsUUID() recipientDepartmentId!:string;
  @ApiProperty({minLength:1,maxLength:4000}) @IsString() @Length(1,4000) @Matches(/\S/) body!:string;
}
