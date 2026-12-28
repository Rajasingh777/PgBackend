import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateRoleDto {
  @ApiProperty({ example: 'Property Manager' })
  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class SetRolePermissionsDto {
  @ApiProperty({
    type: [String],
    example: ['property.view', 'room.view', 'room.assign', 'resident.view'],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  permissionKeys!: string[];
}

export class AssignRoleDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  membershipId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roleId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Omit or null for organization-wide access',
  })
  @IsOptional()
  @IsUUID()
  propertyId?: string;
}
