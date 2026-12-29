import {
  Body,
  Controller,
  Delete,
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
  AddResidentDocumentDto,
  AllocateBedDto,
  CheckoutResidentDto,
  CreateAgreementDto,
  CreateBookingDto,
  CreateResidentDto,
  TransferBedDto,
  UpdateBookingStatusDto,
  UpdateResidentStatusDto,
} from './dto/residents.dto';
import { ResidentsService } from './residents.service';

@ApiTags('Residents, Bookings, Bed Allocations & Checkout')
@ApiBearerAuth('JWT-auth')
@ApiHeader({
  name: 'x-tenant-id',
  description: 'Organization (Tenant) UUID — enforced via PostgreSQL RLS',
  required: true,
})
@UseGuards(TenantGuard, PermissionsGuard)
@Controller()
export class ResidentsController {
  constructor(private readonly residentsService: ResidentsService) {}

  @Get('residents')
  @RequirePermissions('resident.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiOperation({
    summary: 'List residents with current bed/room allocation',
    description:
      'Required permission: `resident.view`. Scoped to authorized properties. Supports `search` and `status` filters.',
  })
  listResidents(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    return this.residentsService.listResidents(tenant, propertyId, {
      search,
      status,
    });
  }

  @Patch('residents/:id')
  @RequirePermissions('resident.update')
  @ApiOperation({ summary: 'Update resident profile details' })
  updateResident(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: Partial<CreateResidentDto>,
  ) {
    return this.residentsService.updateResident(tenant, id, dto);
  }

  @Get('residents/:id')
  @RequirePermissions('resident.view')
  @ApiOperation({ summary: 'View full resident details and status history' })
  getResident(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.residentsService.getResident(tenant, id);
  }

  @Delete('residents/:id')
  @RequirePermissions('resident.update')
  @ApiOperation({ summary: 'Archive (soft-delete) a resident' })
  archiveResident(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.residentsService.archiveResident(tenant, id, user.userId);
  }

  @Post('residents')
  @RequirePermissions('resident.create')
  @ApiOperation({
    summary: 'Onboard a new resident (ENQUIRY)',
    description:
      'Required permission: `resident.create`. Records initial status in `resident_status_history` (append-only).',
  })
  createResident(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateResidentDto,
  ) {
    return this.residentsService.createResident(tenant, user.userId, dto);
  }

  @Patch('residents/:id/status')
  @RequirePermissions('resident.update')
  @ApiOperation({
    summary: 'Update resident lifecycle status',
    description:
      'Required permission: `resident.update`. Logs transition in immutable `resident_status_history`.',
  })
  updateStatus(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateResidentStatusDto,
  ) {
    return this.residentsService.updateStatus(tenant, id, user.userId, dto);
  }

  @Get('bookings')
  @RequirePermissions('resident.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiOperation({
    summary: 'List bed-wise bookings',
    description:
      'Required permission: `resident.view`. ERD Rule: Booking is a reservation separate from actual Stay (`bed_allocations`).',
  })
  listBookings(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.residentsService.listBookings(tenant, propertyId);
  }

  @Post('bookings')
  @RequirePermissions('resident.create')
  @ApiOperation({
    summary: 'Create a bed-wise booking',
    description:
      'Required permission: `resident.create`. ERD Decision: Booking = bed-wise; every bed is independently booked.',
  })
  createBooking(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateBookingDto,
  ) {
    return this.residentsService.createBooking(tenant, user.userId, dto);
  }

  @Post('allocations')
  @RequirePermissions('room.assign')
  @ApiOperation({
    summary: 'Allocate a bed to a resident (transactional)',
    description:
      'Required permission: `room.assign`. SRS 12.2 & DB Rules: Enforces `check_bed_usable` trigger and GIST exclusion constraints (`no_bed_overlap`, `no_resident_overlap`) so two residents can never occupy the same bed.',
  })
  allocateBed(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Body() dto: AllocateBedDto,
  ) {
    return this.residentsService.allocateBed(tenant, user.userId, dto);
  }

  @Post('residents/:id/checkout')
  @RequirePermissions('resident.checkout')
  @ApiOperation({
    summary: 'Checkout resident with security deposit settlement',
    description:
      'Required permission: `resident.checkout`. SRS Module 7 Rules: Checks pending dues via `invoice_balances`, deducts dues + damages from `deposit_accounts`, records immutable `deposit_transactions`, releases bed allocation (`ENDED`), and marks resident `CHECKED_OUT`.',
  })
  checkout(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckoutResidentDto,
  ) {
    return this.residentsService.checkout(tenant, id, user.userId, dto);
  }

  @Get('residents/:id/documents')
  @RequirePermissions('resident.view')
  @ApiOperation({ summary: 'List resident KYC documents' })
  listDocuments(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.residentsService.listDocuments(tenant.tenantId, id);
  }

  @Post('residents/:id/documents')
  @RequirePermissions('resident.update')
  @ApiOperation({ summary: 'Attach a KYC document to a resident' })
  addDocument(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddResidentDocumentDto,
  ) {
    return this.residentsService.addDocument(tenant, id, dto);
  }

  @Patch('residents/documents/:docId/verify')
  @RequirePermissions('resident.update')
  @ApiOperation({ summary: 'Verify a resident KYC document' })
  verifyDocument(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthUser,
    @Param('docId', ParseUUIDPipe) docId: string,
  ) {
    return this.residentsService.verifyDocument(
      tenant.tenantId,
      docId,
      user.userId,
    );
  }

  @Get('residents/:id/agreements')
  @RequirePermissions('resident.view')
  @ApiOperation({ summary: 'List resident agreement versions' })
  listAgreements(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.residentsService.listAgreements(tenant.tenantId, id);
  }

  @Post('residents/:id/agreements')
  @RequirePermissions('resident.update')
  @ApiOperation({ summary: 'Create a new versioned resident agreement' })
  createAgreement(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateAgreementDto,
  ) {
    return this.residentsService.createAgreement(tenant.tenantId, id, dto);
  }

  @Patch('bookings/:id/status')
  @RequirePermissions('resident.update')
  @ApiOperation({ summary: 'Cancel or update bed booking status' })
  updateBookingStatus(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBookingStatusDto,
  ) {
    return this.residentsService.updateBookingStatus(tenant, id, dto);
  }

  @Get('allocations')
  @RequirePermissions('room.view')
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiOperation({ summary: 'List bed allocations (active & historical stays)' })
  listAllocations(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
    @Query('status') status?: string,
  ) {
    return this.residentsService.listAllocations(tenant, propertyId, status);
  }

  @Post('allocations/transfer')
  @RequirePermissions('room.transfer')
  @ApiOperation({
    summary: 'Transfer resident from current active bed to a new bed (transactional)',
    description:
      'SRS 12.2: Ends current ACTIVE allocation and activates new bed in one transaction, preserving historical allocation.',
  })
  transferBed(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: TransferBedDto,
  ) {
    return this.residentsService.transferBed(tenant, dto);
  }
}
