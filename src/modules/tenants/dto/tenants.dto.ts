import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsIn,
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

export class UpdateMemberStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'REVOKED'] })
  @IsIn(['ACTIVE', 'REVOKED'])
  status!: 'ACTIVE' | 'REVOKED';
}

export class ResetMemberPasswordDto {
  @ApiProperty({ minLength: 8, example: 'NewPass@123' })
  @IsString()
  @MinLength(8)
  newPassword!: string;

  @ApiProperty({ minLength: 8, example: 'NewPass@123' })
  @IsString()
  @MinLength(8)
  confirmNewPassword!: string;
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
