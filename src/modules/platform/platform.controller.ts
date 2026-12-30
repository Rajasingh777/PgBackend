import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RootOnly } from '../../common/decorators/root-only.decorator';
import {
  AssignPlatformUserRoleDto,
  BootstrapRootDto,
  CreatePlatformPermissionDto,
  CreatePlatformRoleDto,
  CreatePlatformUserDto,
  CreateSubscriptionInvoiceDto,
  CreateTenantDto,
  RecordSubscriptionPaymentDto,
  ResetUserPasswordDto,
  SetPlanFeaturesDto,
  SetPlatformRolePermissionsDto,
  TenantAuditQueryDto,
  UpdatePlatformSettingDto,
  UpdatePlatformUserStatusDto,
  UpdateSubscriptionStatusDto,
  UpdateTenantModulesDto,
  UpdateTenantStatusDto,
  UpsertSubscriptionPlanDto,
} from './dto/platform.dto';
import { PlatformService } from './platform.service';

@ApiTags('Platform (Root Owner)')
@Controller('platform')
export class PlatformController {
  constructor(private readonly platformService: PlatformService) {}

  @Public()
  @Post('bootstrap-root')
  @ApiOperation({
    summary: 'One-time bootstrap of the single logical Root Platform Owner',
    description:
      'SRS 2.2 Rules: Only ONE logical Root Platform Owner can exist (enforced by partial unique index `one_root` on `platform_users`). Fails with 409 Conflict if root already exists. Logs to `platform_audit_logs`.',
  })
  bootstrapRoot(@Body() dto: BootstrapRootDto, @Req() req: Request) {
    return this.platformService.bootstrapRoot(dto, req.ip);
  }

  @Public()
  @Get('subscription-plans')
  @ApiOperation({
    summary: 'List all available StaySphere subscription plans',
    description:
      'SRS 8.2 Rules: Returns configurable organization plans (STARTER, GROWTH, BUSINESS, ENTERPRISE) and their feature limits (`property_limit`, `bed_limit`).',
  })
  listSubscriptionPlans() {
    return this.platformService.listSubscriptionPlans();
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Post('subscription-plans')
  @ApiOperation({
    summary: 'Create or update a subscription plan (Root Owner Only)',
    description:
      'SRS 2.2 Rules: Root Owner Only. Updates plan pricing/status and logs to `platform_audit_logs`.',
  })
  upsertSubscriptionPlan(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpsertSubscriptionPlanDto,
    @Req() req: Request,
  ) {
    return this.platformService.upsertSubscriptionPlan(
      user.platformUserId!,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Put('subscription-plans/:planId/features')
  @ApiOperation({
    summary: 'Configure plan features and limits (Root Owner Only)',
    description:
      'SRS 8.3 Rules: Configures `property_limit`, `bed_limit`, `staff_limit`, and module flags on a plan.',
  })
  setPlanFeatures(
    @CurrentUser() user: AuthUser,
    @Param('planId', ParseUUIDPipe) planId: string,
    @Body() dto: SetPlanFeaturesDto,
    @Req() req: Request,
  ) {
    return this.platformService.setPlanFeatures(
      user.platformUserId!,
      planId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Get('dashboard')
  @ApiOperation({
    summary: 'Root Owner global platform analytics & subscription revenue',
    description:
      'SRS 2.2 & ERD Rule: Root Owner Only. Runs under `staysphere_platform` (BYPASSRLS). Records mandatory read audit in `platform_audit_logs`.',
  })
  getDashboard(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.platformService.getDashboard(user.platformUserId!, req.ip);
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Get('tenants')
  @ApiOperation({
    summary: 'List all organizations across the platform',
    description:
      'SRS 2.2 & ERD Rule: Root Owner Only. Lists all tenants with active subscription and property counts. Records mandatory read audit in `platform_audit_logs`.',
  })
  listTenants(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.platformService.listTenants(user.platformUserId!, req.ip);
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Get('tenants/:tenantId')
  @ApiOperation({
    summary: 'View any organization details globally (Root Owner Only)',
    description:
      'SRS 2.2 & ERD Rule: Root Owner Only. Audits global read access in `platform_audit_logs`.',
  })
  getTenantDetails(
    @CurrentUser() user: AuthUser,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Req() req: Request,
  ) {
    return this.platformService.getTenantDetails(
      user.platformUserId!,
      tenantId,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Post('tenants')
  @ApiOperation({
    summary: 'Create a new organization with owner account and subscription',
    description:
      'SRS 11.1 & 2.2 Rules: Root Owner Only. Blocks assigning any platform user to tenant memberships. Writes `platform_audit_logs` with mandatory `reason`.',
  })
  createTenant(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateTenantDto,
    @Req() req: Request,
  ) {
    return this.platformService.createTenant(
      user.platformUserId!,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Patch('tenants/:tenantId/status')
  @ApiOperation({
    summary: 'Activate, suspend, or cancel an organization',
    description:
      'SRS 2.2 Rules: Root Owner Only. Updates tenant lifecycle status and logs mandatory `reason` in `platform_audit_logs`.',
  })
  updateTenantStatus(
    @CurrentUser() user: AuthUser,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() dto: UpdateTenantStatusDto,
    @Req() req: Request,
  ) {
    return this.platformService.updateTenantStatus(
      user.platformUserId!,
      tenantId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Get('subscriptions')
  @ApiOperation({
    summary: 'List all organization subscriptions (Root Owner Only)',
    description:
      'SRS 8.4 Rules: Root Owner Only. Lists all tenant subscriptions and logs read access.',
  })
  listSubscriptions(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.platformService.listSubscriptions(user.platformUserId!, req.ip);
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Patch('subscriptions/:subscriptionId/status')
  @ApiOperation({
    summary: 'Override an organization subscription status (Root Owner Only)',
    description:
      'SRS 8.4 Rules: Updates subscription state and logs mandatory `reason` in `platform_audit_logs`.',
  })
  updateSubscriptionStatus(
    @CurrentUser() user: AuthUser,
    @Param('subscriptionId', ParseUUIDPipe) subscriptionId: string,
    @Body() dto: UpdateSubscriptionStatusDto,
    @Req() req: Request,
  ) {
    return this.platformService.updateSubscriptionStatus(
      user.platformUserId!,
      subscriptionId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Post('subscriptions/invoices')
  @ApiOperation({
    summary: 'Issue an organization SaaS subscription invoice (Root Owner Only)',
  })
  createSubscriptionInvoice(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSubscriptionInvoiceDto,
    @Req() req: Request,
  ) {
    return this.platformService.createSubscriptionInvoice(
      user.platformUserId!,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Post('subscriptions/payments')
  @ApiOperation({
    summary: 'Record an organization SaaS subscription payment (Root Owner Only)',
  })
  recordSubscriptionPayment(
    @CurrentUser() user: AuthUser,
    @Body() dto: RecordSubscriptionPaymentDto,
    @Req() req: Request,
  ) {
    return this.platformService.recordSubscriptionPayment(
      user.platformUserId!,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Get('users')
  @ApiOperation({ summary: 'List platform users (Root + Support staff)' })
  listPlatformUsers() {
    return this.platformService.listPlatformUsers();
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Post('users')
  @ApiOperation({
    summary: 'Create a non-root platform support user (Root Owner Only)',
  })
  createPlatformUser(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePlatformUserDto,
    @Req() req: Request,
  ) {
    return this.platformService.createPlatformUser(
      user.platformUserId!,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Patch('users/:platformUserId/status')
  @ApiOperation({
    summary: 'Enable or disable a non-root platform user',
    description: 'Root Platform Owner cannot be disabled.',
  })
  updatePlatformUserStatus(
    @CurrentUser() user: AuthUser,
    @Param('platformUserId', ParseUUIDPipe) targetId: string,
    @Body() dto: UpdatePlatformUserStatusDto,
    @Req() req: Request,
  ) {
    return this.platformService.updatePlatformUserStatus(
      user.platformUserId!,
      targetId,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Get('settings')
  @ApiOperation({
    summary: 'Get global platform settings, branding & global modules',
  })
  getSettings() {
    return this.platformService.getSettings();
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Put('settings')
  @ApiOperation({
    summary:
      'Update global platform setting, branding, or global_modules flags',
  })
  updateSetting(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdatePlatformSettingDto,
    @Req() req: Request,
  ) {
    return this.platformService.updateSetting(
      user.platformUserId!,
      dto,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Get('audit-logs')
  @ApiOperation({
    summary: 'View Root Platform audit logs',
    description:
      'SRS 10.4 Rules: Root Owner Only. `platform_audit_logs` is append-only (UPDATE/DELETE forbidden by DB trigger).',
  })
  getAuditLogs(@Query() query: TenantAuditQueryDto) {
    return this.platformService.getAuditLogs(query.tenantId);
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Post('permissions/seed')
  @ApiOperation({
    summary: 'Seed standard platform permissions (Root Owner Only)',
    description:
      'Idempotently seeds standard `platform.*` permissions so the UI can display checkboxes without manual key entry.',
  })
  seedPlatformPermissions() {
    return this.platformService.seedPlatformPermissions();
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Get('permissions')
  @ApiOperation({ summary: 'List platform-level permissions (Root Owner Only)' })
  listPlatformPermissions() {
    return this.platformService.listPlatformPermissions();
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Post('permissions')
  @ApiOperation({ summary: 'Create a platform-level permission (Root Owner Only)' })
  createPlatformPermission(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePlatformPermissionDto,
    @Req() req: Request,
  ) {
    return this.platformService.createPlatformPermission(
      user.platformUserId!,
      dto.permissionKey,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Get('roles')
  @ApiOperation({ summary: 'List platform-level roles and permissions (Root Owner Only)' })
  listPlatformRoles() {
    return this.platformService.listPlatformRoles();
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Post('roles')
  @ApiOperation({ summary: 'Create a platform-level role (Root Owner Only)' })
  createPlatformRole(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePlatformRoleDto,
    @Req() req: Request,
  ) {
    return this.platformService.createPlatformRole(
      user.platformUserId!,
      dto.name,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Put('roles/:roleId/permissions')
  @ApiOperation({ summary: 'Set permissions on a platform role (Root Owner Only)' })
  setPlatformRolePermissions(
    @CurrentUser() user: AuthUser,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() dto: SetPlatformRolePermissionsDto,
    @Req() req: Request,
  ) {
    return this.platformService.setPlatformRolePermissions(
      user.platformUserId!,
      roleId,
      dto.permissionKeys,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Post('users/:platformUserId/roles')
  @ApiOperation({ summary: 'Assign a platform role to a platform user (Root Owner Only)' })
  assignPlatformUserRole(
    @CurrentUser() user: AuthUser,
    @Param('platformUserId', ParseUUIDPipe) targetId: string,
    @Body() dto: AssignPlatformUserRoleDto,
    @Req() req: Request,
  ) {
    return this.platformService.assignPlatformUserRole(
      user.platformUserId!,
      targetId,
      dto.roleId,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Get('tenants/:tenantId/modules')
  @ApiOperation({
    summary: 'Get enabled modules for an organization (Root Owner Only)',
    description:
      'SRS 2.2 & 3.5: Root Admin decides which modules are visible/enabled for the organization Super Admin.',
  })
  getTenantModules(@Param('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.platformService.getTenantModules(tenantId);
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Put('tenants/:tenantId/modules')
  @ApiOperation({
    summary: 'Configure enabled modules for an organization (Root Owner Only)',
    description:
      'SRS 2.2 & 3.5: Root Admin enables/disables specific modules for an organization Super Admin and logs to `platform_audit_logs`.',
  })
  updateTenantModules(
    @CurrentUser() user: AuthUser,
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Body() dto: UpdateTenantModulesDto,
    @Req() req: Request,
  ) {
    return this.platformService.updateTenantModules(
      user.platformUserId!,
      tenantId,
      dto.modules,
      dto.reason,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Patch('users/:userId/reset-password')
  @ApiOperation({
    summary: 'Reset password for ANY user on the platform (Root Owner Only)',
    description:
      'SRS 2.2: Root Admin can reset the password of any user (platform staff, org owners, employees, residents) and revokes existing sessions.',
  })
  resetAnyUserPassword(
    @CurrentUser() user: AuthUser,
    @Param('userId', ParseUUIDPipe) targetUserId: string,
    @Body() dto: ResetUserPasswordDto,
    @Req() req: Request,
  ) {
    return this.platformService.resetAnyUserPassword(
      user.platformUserId!,
      targetUserId,
      dto.newPassword,
      dto.confirmNewPassword,
      dto.reason,
      req.ip,
    );
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Get('health')
  @ApiOperation({
    summary: 'Detailed per-module & per-API health monitor (Root Owner Only)',
    description:
      'Checks every StaySphere module and lists all mapped APIs with their live status so Root Owner can see if any module or API is down.',
  })
  getSystemHealth(@Req() req: Request) {
    const router = (req.app as any)?._router ?? (req.app as any)?.router;
    const routes: Array<{ method: string; path: string }> = [];
    if (router?.stack) {
      for (const layer of router.stack) {
        if (layer.route?.path) {
          const methods = Object.keys(layer.route.methods || {}).map((m) =>
            m.toUpperCase(),
          );
          for (const method of methods) {
            routes.push({ method, path: layer.route.path });
          }
        }
      }
    }
    return this.platformService.getSystemHealth(routes);
  }
}
