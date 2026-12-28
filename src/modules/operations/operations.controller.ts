import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiQuery,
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
  CreateAssetDto,
  CreateComplaintDto,
  CreateEmployeeDto,
  CreateGatePassDto,
  CreateMessMenuDto,
  CreateMeterReadingDto,
  LogVisitorDto,
  MarkAttendanceDto,
  UpdateComplaintStatusDto,
  UpdateGatePassStatusDto,
} from './dto/operations.dto';
import { OperationsService } from './operations.service';

@ApiTags('Operations (Complaints, Gate Pass, Visitors, Assets, Utilities, Mess, Staff)')
@ApiBearerAuth('JWT-auth')
@ApiHeader({
  name: 'x-tenant-id',
  description: 'Organization (Tenant) UUID — enforced via PostgreSQL RLS',
  required: true,
})
@UseGuards(TenantGuard, PermissionsGuard)
@Controller('operations')
export class OperationsController {
  constructor(private readonly operationsService: OperationsService) {}

  @Get('complaints')
  @RequirePermissions('complaint.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List complaints' })
  listComplaints(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listComplaints(tenant, propertyId);
  }

  @Post('complaints')
  @RequirePermissions('complaint.create')
  @ApiOperation({ summary: 'Raise a complaint' })
  createComplaint(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateComplaintDto,
  ) {
    return this.operationsService.createComplaint(tenant, dto);
  }

  @Patch('complaints/:id/status')
  @RequirePermissions('complaint.resolve')
  @ApiOperation({
    summary: 'Update complaint status with audit comment',
    description:
      'Required permission: `complaint.resolve`. Preserves full status transition history in `complaint_comments`.',
  })
  updateComplaintStatus(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateComplaintStatusDto,
  ) {
    return this.operationsService.updateComplaintStatus(
      tenant,
      id,
      user.userId,
      dto,
    );
  }

  @Post('gate-passes')
  @RequirePermissions('resident.view')
  @ApiOperation({ summary: 'Request a resident gate pass' })
  createGatePass(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateGatePassDto,
  ) {
    return this.operationsService.createGatePass(tenant, dto);
  }

  @Patch('gate-passes/:id/status')
  @RequirePermissions('resident.update')
  @ApiOperation({ summary: 'Approve, reject, or verify gate pass exit/return' })
  updateGatePassStatus(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateGatePassStatusDto,
  ) {
    return this.operationsService.updateGatePassStatus(
      tenant,
      id,
      user.userId,
      dto,
    );
  }

  @Post('visitors/log')
  @RequirePermissions('resident.view')
  @ApiOperation({ summary: 'Log a visitor entry for a resident' })
  logVisitor(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: LogVisitorDto,
  ) {
    return this.operationsService.logVisitor(tenant, user.userId, dto);
  }

  @Post('assets')
  @RequirePermissions('asset.create')
  @ApiOperation({ summary: 'Register a property/room asset' })
  createAsset(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateAssetDto,
  ) {
    return this.operationsService.createAsset(tenant, dto);
  }

  @Get('assets')
  @RequirePermissions('asset.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List assets' })
  listAssets(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listAssets(tenant, propertyId);
  }

  @Post('utilities/meter-readings')
  @RequirePermissions('fee.create')
  @ApiOperation({
    summary: 'Record monthly utility meter reading',
    description:
      'Required permission: `fee.create`. `meter_readings` is protected by `no_delete` trigger and automatically computes `units = current_reading - previous_reading`.',
  })
  recordMeterReading(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateMeterReadingDto,
  ) {
    return this.operationsService.recordMeterReading(tenant, user.userId, dto);
  }

  @Post('mess/menus')
  @RequirePermissions('property.update')
  @ApiOperation({ summary: 'Create or update daily mess menu' })
  upsertMessMenu(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateMessMenuDto,
  ) {
    return this.operationsService.upsertMessMenu(tenant, dto);
  }

  @Post('staff/employees')
  @RequirePermissions('tenant.members.view')
  @ApiOperation({ summary: 'Onboard a staff employee' })
  createEmployee(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateEmployeeDto,
  ) {
    return this.operationsService.createEmployee(tenant.tenantId, dto);
  }

  @Post('staff/attendance')
  @RequirePermissions('tenant.members.view')
  @ApiOperation({ summary: 'Mark daily staff attendance' })
  markAttendance(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: MarkAttendanceDto,
  ) {
    return this.operationsService.markAttendance(tenant.tenantId, dto);
  }
}
