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
import { RequireModule } from '../../common/decorators/module.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { ModuleEntitlementGuard } from '../../common/guards/module-entitlement.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import {
  CreateAssetDto,
  CreateAssetRepairDto,
  CreateComplaintDto,
  CreateElectricityRateDto,
  CreateEmployeeDto,
  CreateGatePassDto,
  CreateHousekeepingTaskDto,
  CreateKitchenItemDto,
  CreateLaundryRequestDto,
  CreateLeaveRequestDto,
  CreateMessMenuDto,
  CreateMeterReadingDto,
  CreateStockTxnDto,
  CreateUtilityMeterDto,
  GenerateElectricityBillDto,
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
@UseGuards(TenantGuard, ModuleEntitlementGuard, PermissionsGuard)
@Controller('operations')
export class OperationsController {
  constructor(private readonly operationsService: OperationsService) {}

  @Get('complaints')
  @RequirePermissions('complaint.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'priority', required: false })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiOperation({ summary: 'List complaints with status, priority, category, and search filters' })
  listComplaints(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('category') category?: string,
    @Query('search') search?: string,
  ) {
    return this.operationsService.listComplaints(tenant, propertyId, {
      status,
      priority,
      category,
      search,
    });
  }

  @Get('complaints/:id')
  @RequirePermissions('complaint.view')
  @ApiOperation({ summary: 'View complaint details and comment/status history' })
  getComplaintDetails(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operationsService.getComplaintDetails(tenant, id);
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

  @Get('gate-passes')
  @RequirePermissions('resident.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List gate passes' })
  listGatePasses(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listGatePasses(tenant, propertyId);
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

  @Get('visitors')
  @RequirePermissions('resident.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List visitor logs' })
  listVisitors(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listVisitors(tenant, propertyId);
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

  @Patch('visitors/:id/exit')
  @RequirePermissions('resident.update')
  @ApiOperation({ summary: 'Mark visitor exit time' })
  markVisitorExit(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operationsService.markVisitorExit(tenant.tenantId, id);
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

  @Get('assets/categories')
  @RequirePermissions('asset.view')
  @ApiOperation({ summary: 'List asset categories (for dynamic dropdowns)' })
  listAssetCategories(@CurrentTenant() tenant: TenantContext) {
    return this.operationsService.listAssetCategories(tenant.tenantId);
  }

  @Get('assets/repairs')
  @RequirePermissions('asset.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List asset repairs' })
  listAssetRepairs(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listAssetRepairs(tenant, propertyId);
  }

  @Post('assets/repairs')
  @RequirePermissions('asset.repair')
  @ApiOperation({ summary: 'Create an asset repair request' })
  createAssetRepair(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateAssetRepairDto,
  ) {
    return this.operationsService.createAssetRepair(tenant, dto);
  }

  @Get('mess/menus')
  @RequireModule('mess')
  @RequirePermissions('property.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List mess menus' })
  listMessMenus(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listMessMenus(tenant, propertyId);
  }

  @Post('mess/menus')
  @RequireModule('mess')
  @RequirePermissions('property.update')
  @ApiOperation({ summary: 'Create or update daily mess menu' })
  upsertMessMenu(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateMessMenuDto,
  ) {
    return this.operationsService.upsertMessMenu(tenant, dto);
  }

  @Get('housekeeping')
  @RequirePermissions('property.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List housekeeping tasks' })
  listHousekeeping(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listHousekeepingTasks(tenant, propertyId);
  }

  @Post('housekeeping')
  @RequirePermissions('property.update')
  @ApiOperation({ summary: 'Schedule a housekeeping task' })
  createHousekeeping(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateHousekeepingTaskDto,
  ) {
    return this.operationsService.createHousekeepingTask(tenant, dto);
  }

  @Patch('housekeeping/:id/status')
  @RequirePermissions('property.update')
  @ApiOperation({ summary: 'Update housekeeping task status (PENDING/IN_PROGRESS/DONE/SKIPPED)' })
  updateHousekeepingStatus(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('status') status: string,
  ) {
    return this.operationsService.updateHousekeepingStatus(
      tenant.tenantId,
      id,
      status,
    );
  }

  @Get('laundry')
  @RequireModule('laundry')
  @RequirePermissions('resident.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List laundry requests' })
  listLaundry(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listLaundryRequests(tenant, propertyId);
  }

  @Post('laundry')
  @RequireModule('laundry')
  @RequirePermissions('resident.update')
  @ApiOperation({ summary: 'Create a laundry request' })
  createLaundry(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateLaundryRequestDto,
  ) {
    return this.operationsService.createLaundryRequest(tenant, dto);
  }

  @Patch('laundry/:id/status')
  @RequireModule('laundry')
  @RequirePermissions('resident.update')
  @ApiOperation({ summary: 'Update laundry request status' })
  updateLaundryStatus(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('status') status: string,
  ) {
    return this.operationsService.updateLaundryStatus(
      tenant.tenantId,
      id,
      status,
    );
  }

  @Get('kitchen/items')
  @RequirePermissions('property.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List kitchen inventory items and stock balances' })
  listKitchenItems(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listKitchenItems(tenant, propertyId);
  }

  @Post('kitchen/items')
  @RequirePermissions('property.update')
  @ApiOperation({ summary: 'Add a kitchen inventory item' })
  createKitchenItem(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateKitchenItemDto,
  ) {
    return this.operationsService.createKitchenItem(tenant, dto);
  }

  @Post('kitchen/transactions')
  @RequirePermissions('property.update')
  @ApiOperation({
    summary: 'Record kitchen stock transaction (PURCHASE/CONSUMPTION/WASTAGE)',
    description:
      'Trigger `apply_stock` automatically updates `kitchen_items.stock_balance` and blocks negative balance.',
  })
  recordStockTxn(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateStockTxnDto,
  ) {
    return this.operationsService.recordStockTxn(tenant, dto);
  }

  @Get('utilities/meters')
  @RequireModule('utilities')
  @RequirePermissions('fee.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List utility meters (for dropdowns & readings)' })
  listUtilityMeters(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listUtilityMeters(tenant, propertyId);
  }

  @Post('utilities/meters')
  @RequireModule('utilities')
  @RequirePermissions('property.update')
  @ApiOperation({ summary: 'Register an electricity or water meter' })
  createUtilityMeter(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateUtilityMeterDto,
  ) {
    return this.operationsService.createUtilityMeter(tenant, dto);
  }

  @Get('utilities/rates')
  @RequireModule('utilities')
  @RequirePermissions('fee.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List electricity rates' })
  listElectricityRates(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listElectricityRates(tenant, propertyId);
  }

  @Post('utilities/rates')
  @RequireModule('utilities')
  @RequirePermissions('fee.create')
  @ApiOperation({
    summary: 'Set monthly electricity rate per unit',
    description:
      'DB Rule: `electricity_rates` is immutable (`no_update`, `no_delete` triggers).',
  })
  createElectricityRate(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateElectricityRateDto,
  ) {
    return this.operationsService.createElectricityRate(tenant, dto);
  }

  @Get('utilities/meter-readings')
  @RequireModule('utilities')
  @RequirePermissions('fee.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List utility meter readings' })
  listMeterReadings(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listMeterReadings(tenant, propertyId);
  }

  @Post('utilities/meter-readings')
  @RequireModule('utilities')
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

  @Get('utilities/electricity-bills')
  @RequireModule('utilities')
  @RequirePermissions('fee.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List generated electricity bills' })
  listElectricityBills(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.operationsService.listElectricityBills(tenant, propertyId);
  }

  @Post('utilities/electricity-bills')
  @RequireModule('utilities')
  @RequirePermissions('fee.create')
  @ApiOperation({
    summary: 'Generate electricity bill (ROOM_INVOICE or RESIDENT_SHARES) from meter reading',
    description:
      'SRS Module 14: Snapshots units & rate, creates `electricity_bills`, auto-issues ROOM or RESIDENT invoices, and links `electricity_bill_shares`.',
  })
  generateElectricityBill(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: GenerateElectricityBillDto,
  ) {
    return this.operationsService.generateElectricityBill(
      tenant,
      user.userId,
      dto,
    );
  }

  @Get('staff/employees')
  @RequirePermissions('tenant.members.view')
  @ApiOperation({ summary: 'List staff employees (for dropdowns & tables)' })
  listEmployees(@CurrentTenant() tenant: TenantContext) {
    return this.operationsService.listEmployees(tenant.tenantId);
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

  @Patch('staff/employees/:id')
  @RequirePermissions('tenant.members.view')
  @ApiOperation({ summary: 'Update employee details or status (ACTIVE/ON_LEAVE/EXITED)' })
  updateEmployee(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: { fullName?: string; phone?: string; monthlySalary?: number; status?: string },
  ) {
    return this.operationsService.updateEmployee(tenant.tenantId, id, dto);
  }

  @Get('staff/attendance')
  @RequirePermissions('tenant.members.view')
  @ApiQuery({ name: 'workDate', required: false })
  @ApiOperation({ summary: 'List staff attendance records' })
  listAttendance(
    @CurrentTenant() tenant: TenantContext,
    @Query('workDate') workDate?: string,
  ) {
    return this.operationsService.listAttendance(tenant.tenantId, workDate);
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

  @Get('staff/leaves')
  @RequirePermissions('tenant.members.view')
  @ApiOperation({ summary: 'List staff leave requests' })
  listLeaveRequests(@CurrentTenant() tenant: TenantContext) {
    return this.operationsService.listLeaveRequests(tenant.tenantId);
  }

  @Post('staff/leaves')
  @RequirePermissions('tenant.members.view')
  @ApiOperation({ summary: 'Create a staff leave request' })
  createLeaveRequest(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateLeaveRequestDto,
  ) {
    return this.operationsService.createLeaveRequest(tenant.tenantId, dto);
  }

  @Patch('staff/leaves/:id/status')
  @RequirePermissions('tenant.members.view')
  @ApiOperation({ summary: 'Approve, reject, or cancel a staff leave request' })
  updateLeaveStatus(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('status') status: string,
  ) {
    return this.operationsService.updateLeaveStatus(tenant.tenantId, id, status);
  }
}
