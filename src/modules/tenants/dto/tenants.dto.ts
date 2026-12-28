import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsObject, IsOptional, IsString } from 'class-validator';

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
