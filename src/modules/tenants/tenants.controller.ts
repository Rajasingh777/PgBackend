import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  AuthUser,
  CurrentTenant,
  CurrentUser,
  TenantContext,
} from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import {
  AddTenantMemberDto,
  ResetMemberPasswordDto,
  UpdateMemberStatusDto,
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

  @Get('context')
  @ApiOperation({
    summary: 'Get organization navigation context (authorized PGs + Root-configured enabledModules + permissions)',
    description:
      'SRS 3.5 Rules: Returns the user’s authorized properties (for the PG switcher), effective permissions, and Root-Owner-configured `enabledModules` so the frontend builds the sidebar dynamically.',
  })
  getContext(@CurrentTenant() tenant: TenantContext) {
    return this.tenantsService.getContext(tenant);
  }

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

  @Patch('members/:membershipId/status')
  @RequirePermissions('role.assign')
  @ApiOperation({
    summary: 'Activate or deactivate (revoke) an organization member',
    description:
      'Required permission: `role.assign`. Setting status to `REVOKED` immediately blocks organization access in TenantGuard. Organization owner cannot be deactivated.',
  })
  updateMemberStatus(
    @CurrentTenant() tenant: TenantContext,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Body() dto: UpdateMemberStatusDto,
  ) {
    return this.tenantsService.updateMemberStatus(
      tenant.tenantId,
      membershipId,
      dto.status,
    );
  }

  @Get('audit-logs')
  @RequirePermissions('role.view')
  @ApiOperation({
    summary: 'View organization audit logs',
    description:
      'SRS 10.4 Rules: `audit_logs` is append-only (UPDATE/DELETE forbidden by DB trigger).',
  })
  getAuditLogs(@CurrentTenant() tenant: TenantContext) {
    return this.tenantsService.getAuditLogs(tenant.tenantId);
  }

  @Patch('members/:membershipId/reset-password')
  @RequirePermissions('role.assign')
  @ApiOperation({
    summary: 'Reset password for a non-owner member in this organization',
    description:
      'Organization Super Admin / authorized admin can reset password for lower (non-owner) members in their organization and revoke active sessions.',
  })
  resetMemberPassword(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Body() dto: ResetMemberPasswordDto,
  ) {
    return this.tenantsService.resetMemberPassword(
      tenant,
      user.userId,
      membershipId,
      dto.newPassword,
      dto.confirmNewPassword,
    );
  }
}
