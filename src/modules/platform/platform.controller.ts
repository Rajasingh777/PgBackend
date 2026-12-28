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
  BootstrapRootDto,
  CreateTenantDto,
  TenantAuditQueryDto,
  UpdatePlatformSettingDto,
  UpdateSubscriptionStatusDto,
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
  @Get('dashboard')
  @ApiOperation({
    summary: 'Root Owner global platform analytics',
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
      'SRS 11.1 Rules: Root Owner Only. Atomically creates tenant (unique slug), `tenant_settings`, organization-level `subscriptions`, owner user + `tenant_memberships (is_owner=true)`, and writes `platform_audit_logs` with mandatory `reason`.',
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
      'SRS 2.2 Rules: Root Owner Only. Updates tenant lifecycle status (CREATED/ACTIVE/SUSPENDED/CANCELLED) and logs mandatory `reason` in `platform_audit_logs`.',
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
  @Get('settings')
  @ApiOperation({ summary: 'Get global platform settings & branding' })
  getSettings() {
    return this.platformService.getSettings();
  }

  @ApiBearerAuth('JWT-auth')
  @RootOnly()
  @Put('settings')
  @ApiOperation({ summary: 'Update global platform setting or branding' })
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
}
