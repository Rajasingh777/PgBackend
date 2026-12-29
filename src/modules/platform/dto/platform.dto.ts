import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class BootstrapRootDto {
  @ApiProperty({ example: 'root@staysphere.in' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Platform Root Owner' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiProperty({ minLength: 8, example: 'RootPass@123' })
  @IsString()
  @MinLength(8)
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

export class PlanFeatureInputDto {
  @ApiProperty({ example: 'property_limit' })
  @IsString()
  @IsNotEmpty()
  featureKey!: string;

  @ApiProperty({ default: true })
  @IsBoolean()
  enabled!: boolean;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsInt()
  @Min(0)
  limitValue?: number;
}

export class SetPlanFeaturesDto {
  @ApiProperty({ type: [PlanFeatureInputDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => PlanFeatureInputDto)
  features!: PlanFeatureInputDto[];

  @ApiProperty({ example: 'Configured plan entitlements' })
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

export class CreatePlatformUserDto {
  @ApiProperty({ example: 'support@staysphere.in' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Support Lead' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiProperty({ minLength: 8, example: 'SupportPass@123' })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiPropertyOptional({ example: 'Support Escalation' })
  @IsOptional()
  @IsString()
  roleName?: string;

  @ApiProperty({ example: 'Onboarding platform support staff' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class UpdatePlatformUserStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'DISABLED'] })
  @IsIn(['ACTIVE', 'DISABLED'])
  status!: 'ACTIVE' | 'DISABLED';

  @ApiProperty({ example: 'Disabled inactive support user' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class CreateSubscriptionInvoiceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  tenantId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  subscriptionId!: string;

  @ApiProperty({ example: 'SUB-INV-2027-001' })
  @IsString()
  @IsNotEmpty()
  invoiceNo!: string;

  @ApiProperty({ example: '2027-01-01' })
  @IsDateString()
  periodStart!: string;

  @ApiProperty({ example: '2027-01-31' })
  @IsDateString()
  periodEnd!: string;

  @ApiProperty({ example: 4999 })
  @IsNumber()
  @Min(0)
  amount!: number;

  @ApiProperty({ example: 'Monthly SaaS billing invoice' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class RecordSubscriptionPaymentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  tenantId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  subscriptionInvoiceId!: string;

  @ApiProperty({ example: 'razorpay' })
  @IsString()
  @IsNotEmpty()
  gateway!: string;

  @ApiProperty({ example: 'pay_sub_123456' })
  @IsString()
  @IsNotEmpty()
  gatewayPaymentId!: string;

  @ApiProperty({ example: 4999 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiProperty({ example: 'SaaS subscription payment settled' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class CreatePlatformPermissionDto {
  @ApiProperty({ example: 'platform.tenants.manage' })
  @IsString()
  @IsNotEmpty()
  permissionKey!: string;
}

export class CreatePlatformRoleDto {
  @ApiProperty({ example: 'Support Lead' })
  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class SetPlatformRolePermissionsDto {
  @ApiProperty({ type: [String], example: ['platform.tenants.view'] })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  permissionKeys!: string[];
}

export class AssignPlatformUserRoleDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roleId!: string;
}

export class UpdateTenantModulesDto {
  @ApiProperty({
    example: {
      dashboard: true,
      properties: true,
      residents: true,
      finance: true,
      expenses: true,
      complaints: true,
      gatePass: true,
      visitors: true,
      assets: true,
      utilities: true,
      mess: false,
      laundry: false,
      housekeeping: true,
      staff: true,
      approvals: true,
      reports: true,
    },
  })
  @IsObject()
  modules!: Record<string, boolean>;

  @ApiProperty({ example: 'Configured allowed modules for organization' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class ResetUserPasswordDto {
  @ApiProperty({ minLength: 8, example: 'NewPass@123' })
  @IsString()
  @MinLength(8)
  newPassword!: string;

  @ApiProperty({ minLength: 8, example: 'NewPass@123' })
  @IsString()
  @MinLength(8)
  confirmNewPassword!: string;

  @ApiPropertyOptional({ example: 'Password reset by Root Admin' })
  @IsOptional()
  @IsString()
  reason?: string;
}
