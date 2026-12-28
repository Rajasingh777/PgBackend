import { Body, Controller, Get, Patch, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentTenant,
  TenantContext,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import {
  AddTenantMemberDto,
  UpdateTenantProfileDto,
  UpdateTenantSettingsDto,
} from './dto/tenants.dto';
import { TenantsService } from './tenants.service';

@ApiTags('Tenant (Organization)')
@ApiBearerAuth('JWT-auth')
@ApiHeader({
  name: 'x-tenant-id',
  description: 'Organization (Tenant) UUID — enforced via PostgreSQL RLS',
  required: true,
})
@UseGuards(TenantGuard, PermissionsGuard)
@Controller('tenant')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get('profile')
  @RequirePermissions('tenant.profile.view')
  @ApiOperation({
    summary: 'Get organization profile',
    description:
      'Required permission: `tenant.profile.view`. Enforces active `tenant_memberships` and PostgreSQL RLS (`staysphere_app`).',
  })
  getProfile(@CurrentTenant() tenant: TenantContext) {
    return this.tenantsService.getProfile(tenant.tenantId);
  }

  @Patch('profile')
  @RequirePermissions('tenant.profile.update')
  @ApiOperation({
    summary: 'Update organization profile',
    description:
      'Required permission: `tenant.profile.update`. Only organization name can be updated by tenant app (`GRANT UPDATE (name) ON tenants TO staysphere_app`).',
  })
  updateProfile(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: UpdateTenantProfileDto,
  ) {
    return this.tenantsService.updateProfile(tenant.tenantId, dto);
  }

  @Get('settings')
  @RequirePermissions('tenant.settings.view')
  @ApiOperation({
    summary: 'Get organization settings',
    description:
      'Required permission: `tenant.settings.view`. Returns timezone (default Asia/Kolkata), currency (INR), agreement_required, and custom settings.',
  })
  getSettings(@CurrentTenant() tenant: TenantContext) {
    return this.tenantsService.getSettings(tenant.tenantId);
  }

  @Patch('settings')
  @RequirePermissions('tenant.settings.update')
  @ApiOperation({
    summary: 'Update organization settings',
    description: 'Required permission: `tenant.settings.update`.',
  })
  updateSettings(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: UpdateTenantSettingsDto,
  ) {
    return this.tenantsService.updateSettings(tenant.tenantId, dto);
  }

  @Get('subscription')
  @RequirePermissions('tenant.subscription.view')
  @ApiOperation({
    summary: 'View organization subscription and usage',
    description:
      'Required permission: `tenant.subscription.view`. SRS 4.4 Rules: Subscriptions are read-only for `staysphere_app`; returns live property, bed, and member usage.',
  })
  getSubscription(@CurrentTenant() tenant: TenantContext) {
    return this.tenantsService.getSubscription(tenant.tenantId);
  }

  @Get('members')
  @RequirePermissions('tenant.members.view')
  @ApiOperation({
    summary: 'List organization members',
    description:
      'Required permission: `tenant.members.view`. Password hash is never accessible to `staysphere_app`.',
  })
  listMembers(@CurrentTenant() tenant: TenantContext) {
    return this.tenantsService.listMembers(tenant.tenantId);
  }

  @Post('members')
  @RequirePermissions('role.assign')
  @ApiOperation({
    summary: 'Add a member to the organization',
    description:
      'Required permission: `role.assign`. Creates user if needed and links active `tenant_memberships`.',
  })
  addMember(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: AddTenantMemberDto,
  ) {
    return this.tenantsService.addMember(tenant.tenantId, dto);
  }
}
