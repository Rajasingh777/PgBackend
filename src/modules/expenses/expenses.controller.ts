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
  ApproveExpenseDto,
  CreateExpenseCategoryDto,
  CreateExpenseDto,
  CreateVendorDto,
  RecordVendorPaymentDto,
  UpdateVendorDto,
} from './dto/expenses.dto';
import { ExpensesService } from './expenses.service';

@ApiTags('Expenses & Vendors')
@ApiBearerAuth('JWT-auth')
@ApiHeader({
  name: 'x-tenant-id',
  description: 'Organization (Tenant) UUID — enforced via PostgreSQL RLS',
  required: true,
})
@RequireModule('expenses')
@UseGuards(TenantGuard, ModuleEntitlementGuard, PermissionsGuard)
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @Post('vendors')
  @RequirePermissions('expense.create')
  @ApiOperation({ summary: 'Register a vendor' })
  createVendor(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateVendorDto,
  ) {
    return this.expensesService.createVendor(tenant.tenantId, dto);
  }

  @Get('vendors')
  @RequirePermissions('expense.view')
  @ApiQuery({ name: 'search', required: false })
  @ApiOperation({ summary: 'List vendors with optional search filter' })
  listVendors(
    @CurrentTenant() tenant: TenantContext,
    @Query('search') search?: string,
  ) {
    return this.expensesService.listVendors(tenant.tenantId, search);
  }

  @Patch('vendors/:id')
  @RequirePermissions('expense.create')
  @ApiOperation({ summary: 'Update vendor name or phone' })
  updateVendor(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVendorDto,
  ) {
    return this.expensesService.updateVendor(tenant.tenantId, id, dto);
  }

  @Post('categories')
  @RequirePermissions('expense.create')
  @ApiOperation({ summary: 'Create an expense category' })
  createCategory(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateExpenseCategoryDto,
  ) {
    return this.expensesService.createCategory(tenant.tenantId, dto);
  }

  @Get('categories')
  @RequirePermissions('expense.view')
  @ApiOperation({ summary: 'List expense categories (for dynamic dropdowns)' })
  listCategories(@CurrentTenant() tenant: TenantContext) {
    return this.expensesService.listCategories(tenant.tenantId);
  }

  @Get()
  @RequirePermissions('expense.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiQuery({ name: 'approvalStatus', required: false, enum: ['PENDING', 'APPROVED', 'REJECTED'] })
  @ApiQuery({ name: 'search', required: false })
  @ApiOperation({ summary: 'List property expenses with status and search filters' })
  listExpenses(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
    @Query('approvalStatus') approvalStatus?: string,
    @Query('search') search?: string,
  ) {
    return this.expensesService.listExpenses(tenant, propertyId, {
      approvalStatus,
      search,
    });
  }

  @Post()
  @RequirePermissions('expense.create')
  @ApiOperation({
    summary: 'Record an expense (starts as PENDING)',
    description:
      'Required permission: `expense.create`. Expenses cannot be deleted (`no_delete` trigger).',
  })
  createExpense(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateExpenseDto,
  ) {
    return this.expensesService.createExpense(tenant, user.userId, dto);
  }

  @Patch(':id/approve')
  @RequirePermissions('expense.approve')
  @ApiOperation({
    summary: 'Approve or reject an expense',
    description:
      'Required permission: `expense.approve`. DB Rule: `approved_by <> submitted_by` — submitter cannot self-approve.',
  })
  approveExpense(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveExpenseDto,
  ) {
    return this.expensesService.approveExpense(tenant, id, user.userId, dto);
  }

  @Post('vendor-payments')
  @RequirePermissions('expense.approve')
  @ApiOperation({ summary: 'Record an idempotent vendor payment' })
  recordVendorPayment(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: RecordVendorPaymentDto,
  ) {
    return this.expensesService.recordVendorPayment(tenant.tenantId, dto);
  }
}
