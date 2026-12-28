import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
  MinLength,
} from 'class-validator';

export class BootstrapRootDto {
  @ApiProperty({ example: 'root@staysphere.in' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Platform Root Owner' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiProperty({ minLength: 10, example: 'RootPass@12345' })
  @IsString()
  @MinLength(10)
  password!: string;
}

export class CreateTenantDto {
  @ApiProperty({ example: 'Urban Stay' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'urban-stay' })
  @IsString()
  @Matches(/^[a-z0-9-]+$/)
  slug!: string;

  @ApiProperty({ example: 'owner@urbanstay.in' })
  @IsEmail()
  ownerEmail!: string;

  @ApiProperty({ example: 'Amit Verma' })
  @IsString()
  @IsNotEmpty()
  ownerFullName!: string;

  @ApiPropertyOptional({ example: '+919811112222' })
  @IsOptional()
  @IsString()
  ownerPhone?: string;

  @ApiProperty({ minLength: 8, example: 'OwnerPass@123' })
  @IsString()
  @MinLength(8)
  ownerPassword!: string;

  @ApiProperty({
    enum: ['STARTER', 'GROWTH', 'BUSINESS', 'ENTERPRISE'],
    example: 'BUSINESS',
  })
  @IsIn(['STARTER', 'GROWTH', 'BUSINESS', 'ENTERPRISE'])
  planCode!: string;

  @ApiProperty({
    enum: ['TRIAL', 'ACTIVE'],
    default: 'ACTIVE',
  })
  @IsIn(['TRIAL', 'ACTIVE'])
  subscriptionStatus!: string;

  @ApiProperty({ example: 'New customer onboarding via Root Admin' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class UpdateTenantStatusDto {
  @ApiProperty({ enum: ['CREATED', 'ACTIVE', 'SUSPENDED', 'CANCELLED'] })
  @IsIn(['CREATED', 'ACTIVE', 'SUSPENDED', 'CANCELLED'])
  status!: string;

  @ApiProperty({ example: 'Non-payment suspension or reactivation' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class TenantAuditQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  tenantId?: string;
}

export class UpsertSubscriptionPlanDto {
  @ApiProperty({ example: 'PRO_PLUS' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Pro Plus' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 7999 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlyPrice?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiProperty({ example: 'Root Owner plan update' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class UpdateSubscriptionStatusDto {
  @ApiProperty({
    enum: [
      'TRIAL',
      'ACTIVE',
      'PAST_DUE',
      'GRACE_PERIOD',
      'RESTRICTED',
      'SUSPENDED',
      'CANCELLED',
      'EXPIRED',
    ],
  })
  @IsIn([
    'TRIAL',
    'ACTIVE',
    'PAST_DUE',
    'GRACE_PERIOD',
    'RESTRICTED',
    'SUSPENDED',
    'CANCELLED',
    'EXPIRED',
  ])
  status!: string;

  @ApiProperty({ example: 'Manual subscription status override' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class UpdatePlatformSettingDto {
  @ApiProperty({ example: 'branding' })
  @IsString()
  @IsNotEmpty()
  key!: string;

  @ApiProperty({ example: { appName: 'StaySphere', primaryColor: '#2563EB' } })
  @IsObject()
  value!: Record<string, unknown>;

  @ApiProperty({ example: 'Updated platform branding' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}
