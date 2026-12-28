import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class AddTenantMemberDto {
  @ApiProperty({ example: 'manager@urbanstay.in' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Rahul Manager' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiPropertyOptional({ example: '+919811119999' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({ minLength: 8, example: 'MemberPass@123' })
  @IsString()
  @MinLength(8)
  password!: string;
}

export class UpdateTenantProfileDto {
  @ApiPropertyOptional({ example: 'Urban Stay Living Pvt Ltd' })
  @IsOptional()
  @IsString()
  name?: string;
}

export class UpdateTenantSettingsDto {
  @ApiPropertyOptional({ example: 'Asia/Kolkata' })
  @IsOptional()
  @IsString()
  timezone?: string;

  @ApiPropertyOptional({ example: 'INR' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  agreementRequired?: boolean;

  @ApiPropertyOptional({ example: { lateFeeGraceDays: 5 } })
  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;
}
