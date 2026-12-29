import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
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
import { Public } from '../../common/decorators/public.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import {
  AssignRoleDto,
  CreateRoleDto,
  SetRolePermissionsDto,
} from './dto/roles.dto';
import { RolesService } from './roles.service';

@ApiTags('Roles & Permissions (RBAC)')
@Controller()
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Public()
  @Post('permissions/seed')
  @ApiOperation({
    summary: 'Seed default StaySphere RBAC permissions',
    description:
      'SRS 3.1 Rules: Idempotently seeds `module.resource.action` permission keys (dashboard, tenant, property, room, resident, fee, complaint, asset, expense, role).',
  })
  seedPermissions() {
    return this.rolesService.seedPermissions();
  }

  @ApiBearerAuth('JWT-auth')
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @UseGuards(TenantGuard, PermissionsGuard)
  @RequirePermissions('role.view')
  @Get('permissions')
  @ApiOperation({
    summary: 'List all available permissions',
    description: 'Required permission: `role.view`.',
  })
  listPermissions(@CurrentTenant() tenant: TenantContext) {
    return this.rolesService.listPermissions(tenant.tenantId);
  }

  @ApiBearerAuth('JWT-auth')
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @UseGuards(TenantGuard, PermissionsGuard)
  @RequirePermissions('role.view')
  @Get('roles')
  @ApiOperation({
    summary: 'List custom roles for this organization',
    description:
      'Required permission: `role.view`. SRS 2.4 Rules: Roles are custom per organization and never hardcoded.',
  })
  listRoles(@CurrentTenant() tenant: TenantContext) {
    return this.rolesService.listRoles(tenant.tenantId);
  }

  @ApiBearerAuth('JWT-auth')
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @UseGuards(TenantGuard, PermissionsGuard)
  @RequirePermissions('role.create')
  @Post('roles')
  @ApiOperation({
    summary: 'Create a custom role for this organization',
    description: 'Required permission: `role.create`.',
  })
  createRole(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateRoleDto,
  ) {
    return this.rolesService.createRole(tenant.tenantId, dto);
  }

  @ApiBearerAuth('JWT-auth')
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @UseGuards(TenantGuard, PermissionsGuard)
  @RequirePermissions('role.update')
  @Patch('roles/:roleId')
  @ApiOperation({ summary: 'Rename a custom role' })
  renameRole(
    @CurrentTenant() tenant: TenantContext,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() dto: CreateRoleDto,
  ) {
    return this.rolesService.renameRole(tenant.tenantId, roleId, dto.name);
  }

  @ApiBearerAuth('JWT-auth')
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @UseGuards(TenantGuard, PermissionsGuard)
  @RequirePermissions('role.update')
  @Delete('roles/:roleId')
  @ApiOperation({ summary: 'Delete an unused custom role' })
  deleteRole(
    @CurrentTenant() tenant: TenantContext,
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ) {
    return this.rolesService.deleteRole(tenant.tenantId, roleId);
  }

  @ApiBearerAuth('JWT-auth')
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @UseGuards(TenantGuard, PermissionsGuard)
  @RequirePermissions('role.update')
  @Put('roles/:roleId/permissions')
  @ApiOperation({
    summary: 'Set permissions on a custom role',
    description:
      'Required permission: `role.update`. SRS 3.3 Delegation Rule: Non-owners cannot grant permissions they do not possess.',
  })
  setRolePermissions(
    @CurrentTenant() tenant: TenantContext,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body() dto: SetRolePermissionsDto,
  ) {
    return this.rolesService.setRolePermissions(tenant, roleId, dto);
  }

  @ApiBearerAuth('JWT-auth')
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @UseGuards(TenantGuard, PermissionsGuard)
  @RequirePermissions('role.assign')
  @Post('roles/assign')
  @ApiOperation({
    summary: 'Assign a role to an organization member (tenant-wide or property-scoped)',
    description:
      'Required permission: `role.assign`. SRS 3.3 Delegation Rule: Non-owners cannot assign roles outside their own property scope.',
  })
  assignRole(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: AssignRoleDto,
  ) {
    return this.rolesService.assignRole(tenant, user.userId, dto);
  }

  @ApiBearerAuth('JWT-auth')
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @UseGuards(TenantGuard, PermissionsGuard)
  @RequirePermissions('role.view')
  @Get('roles/assignments')
  @ApiOperation({ summary: 'List all member role assignments in this organization' })
  listAssignments(@CurrentTenant() tenant: TenantContext) {
    return this.rolesService.listAssignments(tenant.tenantId);
  }

  @ApiBearerAuth('JWT-auth')
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @UseGuards(TenantGuard, PermissionsGuard)
  @RequirePermissions('role.view')
  @Get('designations')
  @ApiOperation({ summary: 'List employee designations (job titles)' })
  listDesignations(@CurrentTenant() tenant: TenantContext) {
    return this.rolesService.listDesignations(tenant.tenantId);
  }

  @ApiBearerAuth('JWT-auth')
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @UseGuards(TenantGuard, PermissionsGuard)
  @RequirePermissions('role.create')
  @Post('designations')
  @ApiOperation({ summary: 'Create an employee designation (separate from RBAC role)' })
  createDesignation(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateRoleDto,
  ) {
    return this.rolesService.createDesignation(tenant.tenantId, dto.name);
  }
}
