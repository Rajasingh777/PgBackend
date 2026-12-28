import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
  UpdateTenantStatusDto,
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
