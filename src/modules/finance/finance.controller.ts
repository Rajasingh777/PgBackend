import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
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
import { Public } from '../../common/decorators/public.decorator';
import { ModuleEntitlementGuard } from '../../common/guards/module-entitlement.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';
import {
  CreateCreditNoteDto,
  CreateFeePlanDto,
  CreateFeeTypeDto,
  CreateInvoiceDto,
  CreateRefundDto,
  DepositTransactionDto,
  RecordPaymentDto,
} from './dto/finance.dto';
import { FinanceService } from './finance.service';

@ApiTags('Finance (Fees, Dual-Scope Invoices, Payments, Refunds & Deposits)')
@ApiBearerAuth('JWT-auth')
@ApiHeader({
  name: 'x-tenant-id',
  description: 'Organization (Tenant) UUID — enforced via PostgreSQL RLS',
  required: true,
})
@RequireModule('finance')
@UseGuards(TenantGuard, ModuleEntitlementGuard, PermissionsGuard)
@Controller('finance')
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  @Public()
  @Post('payments/webhooks')
  @ApiOperation({
    summary: 'Payment gateway webhook receiver (idempotent replay protection)',
    description:
      'SRS 6 & 12.1 Rules: Verifies HMAC signature when `PAYMENT_WEBHOOK_SECRET` is configured and deduplicates `(gateway, eventId)` in `webhook_events`.',
  })
  handleWebhook(
    @Headers('x-webhook-gateway') gateway = 'razorpay',
    @Headers('x-webhook-event-id') eventId: string,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Body() payload: Record<string, unknown>,
  ) {
    return this.financeService.handlePaymentWebhook(
      gateway,
      eventId || String(payload.eventId ?? Date.now()),
      signature,
      payload,
    );
  }

  @Post('fee-types')
  @RequirePermissions('fee.create')
  @ApiOperation({
    summary: 'Create a fee type (e.g. RENT, ELECTRICITY, FOOD)',
    description: 'Required permission: `fee.create`.',
  })
  createFeeType(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateFeeTypeDto,
  ) {
    return this.financeService.createFeeType(tenant.tenantId, dto);
  }

  @Get('fee-types')
  @RequirePermissions('fee.view')
  @ApiOperation({ summary: 'List fee types' })
  listFeeTypes(@CurrentTenant() tenant: TenantContext) {
    return this.financeService.listFeeTypes(tenant.tenantId);
  }

  @Post('fee-plans')
  @RequirePermissions('fee.create')
  @ApiOperation({
    summary: 'Create a property fee plan',
    description: 'Required permission: `fee.create`.',
  })
  createFeePlan(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: CreateFeePlanDto,
  ) {
    return this.financeService.createFeePlan(tenant, dto);
  }

  @Get('fee-plans')
  @RequirePermissions('fee.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List property fee plans' })
  listFeePlans(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.financeService.listFeePlans(tenant, propertyId);
  }

  @Get('invoices')
  @RequirePermissions('fee.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiQuery({ name: 'billingScope', required: false, enum: ['RESIDENT', 'ROOM'] })
  @ApiQuery({ name: 'status', required: false, enum: ['DRAFT', 'ISSUED', 'VOID'] })
  @ApiQuery({ name: 'search', required: false })
  @ApiOperation({
    summary: 'List invoices with live outstanding balance',
    description:
      'Required permission: `fee.view`. Uses `invoice_balances` view (security_invoker RLS). Supports `billingScope`, `status`, and `search` filters.',
  })
  listInvoices(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
    @Query('billingScope') billingScope?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return this.financeService.listInvoices(tenant, propertyId, {
      billingScope,
      status,
      search,
    });
  }

  @Post('invoices')
  @RequirePermissions('fee.create')
  @ApiOperation({
    summary: 'Create and issue a RESIDENT-wise or ROOM-wise invoice',
    description:
      'Required permission: `fee.create`. ERD & SRS Rules: Supports `billingScope = RESIDENT | ROOM`. Created as DRAFT then ISSUED (`guard_invoice` trigger enforces item sum = total_amount; ISSUED invoices are immutable). Records `financial_ledger` entry.',
  })
  createInvoice(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateInvoiceDto,
  ) {
    return this.financeService.createAndIssueInvoice(tenant, user.userId, dto);
  }

  @Get('payments')
  @RequirePermissions('fee.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({ summary: 'List recorded payments with resident details' })
  listPayments(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.financeService.listPayments(tenant, propertyId);
  }

  @Post('payments')
  @RequirePermissions('fee.collect')
  @ApiOperation({
    summary: 'Record an idempotent payment and optionally allocate to an invoice',
    description:
      'Required permission: `fee.collect`. SRS 12.1 & DB Rules: Enforces `idempotency_key`, unique `(gateway, gateway_payment_id)`, and `check_allocation` trigger (prevents invoice over-pay or cross-resident allocation).',
  })
  recordPayment(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: RecordPaymentDto,
  ) {
    return this.financeService.recordPayment(tenant, user.userId, dto);
  }

  @Post('refunds')
  @RequirePermissions('fee.refund')
  @ApiOperation({
    summary: 'Issue a refund on unallocated successful payment funds',
    description:
      'Required permission: `fee.refund`. DB trigger `check_refund` ensures only unallocated successful payment funds can be refunded.',
  })
  createRefund(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateRefundDto,
  ) {
    return this.financeService.createRefund(tenant, user.userId, dto);
  }

  @Post('credit-notes')
  @RequirePermissions('fee.approve')
  @ApiOperation({
    summary: 'Issue an immutable credit note on an ISSUED invoice',
    description:
      'Required permission: `fee.approve`. SRS 6 Rules: Corrections to issued invoices use `credit_notes` (enforced by `check_credit_note` trigger).',
  })
  createCreditNote(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCreditNoteDto,
  ) {
    return this.financeService.createCreditNote(tenant, user.userId, dto);
  }

  @Post('deposits/transactions')
  @RequirePermissions('fee.collect')
  @ApiOperation({
    summary: 'Collect, deduct, or refund resident security deposit',
    description:
      'Required permission: `fee.collect`. Append-only `deposit_transactions`; DB trigger `check_deposit` prevents balance from going negative.',
  })
  recordDepositTransaction(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: DepositTransactionDto,
  ) {
    return this.financeService.recordDepositTransaction(
      tenant,
      user.userId,
      dto,
    );
  }

  @Get('deposits/:residentId')
  @RequirePermissions('fee.view')
  @ApiOperation({ summary: 'Get resident security deposit account and balance' })
  getDepositBalance(
    @CurrentTenant() tenant: TenantContext,
    @Param('residentId', ParseUUIDPipe) residentId: string,
  ) {
    return this.financeService.getDepositBalance(tenant.tenantId, residentId);
  }
}
