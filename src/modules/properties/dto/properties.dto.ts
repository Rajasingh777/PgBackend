import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreatePropertyDto {
  @ApiProperty({ example: 'PROP-NOIDA-01' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Royal PG Sector 62' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({
    enum: [
      'BOYS_PG',
      'GIRLS_PG',
      'COLIVING',
      'HOSTEL',
      'RENTAL_FLAT',
      'STUDENT',
      'PROFESSIONAL',
    ],
    example: 'BOYS_PG',
  })
  @IsIn([
    'BOYS_PG',
    'GIRLS_PG',
    'COLIVING',
    'HOSTEL',
    'RENTAL_FLAT',
    'STUDENT',
    'PROFESSIONAL',
  ])
  propertyType!: string;

  @ApiProperty({ example: 'B-42, Sector 62' })
  @IsString()
  @IsNotEmpty()
  address!: string;

  @ApiProperty({ example: 'Noida' })
  @IsString()
  @IsNotEmpty()
  city!: string;

  @ApiProperty({ example: 'Uttar Pradesh' })
  @IsString()
  @IsNotEmpty()
  state!: string;

  @ApiProperty({ example: '201301' })
  @IsString()
  @IsNotEmpty()
  pincode!: string;

  @ApiPropertyOptional({ example: '+919811112222' })
  @IsOptional()
  @IsString()
  contactPhone?: string;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  bedCapacityLimit?: number;
}

export class CreateBuildingDto {
  @ApiProperty({ example: 'Block A' })
  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class CreateFloorDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  floorNumber!: number;
}

export class CreateRoomDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  buildingId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  floorId!: string;

  @ApiProperty({ example: '101' })
  @IsString()
  @IsNotEmpty()
  roomNumber!: string;

  @ApiPropertyOptional({ example: 'Twin Sharing AC' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiProperty({ example: 2, minimum: 1, maximum: 50 })
  @IsInt()
  @Min(1)
  @Max(50)
  sharingCapacity!: number;

  @ApiProperty({ example: 9500 })
  @IsNumber()
  @Min(0)
  baseRent!: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isAc?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  hasAttachedBath?: boolean;
}

export class CreateBedDto {
  @ApiProperty({ example: '101-A' })
  @IsString()
  @IsNotEmpty()
  bedNumber!: string;
}

export class UpdatePropertyDto {
  @ApiPropertyOptional() @IsOptional() @IsString() name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() address?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() city?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() state?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() pincode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() contactPhone?: string;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE', 'ARCHIVED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE', 'ARCHIVED'])
  status?: string;
}

export class UpdateRoomDto {
  @ApiPropertyOptional() @IsOptional() @IsString() category?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) baseRent?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isAc?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() hasAttachedBath?: boolean;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'MAINTENANCE', 'RETIRED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'MAINTENANCE', 'RETIRED'])
  status?: string;
}

export class UpdateBedDto {
  @ApiPropertyOptional({ enum: ['ACTIVE', 'BLOCKED', 'MAINTENANCE', 'RETIRED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'BLOCKED', 'MAINTENANCE', 'RETIRED'])
  status?: string;
}
