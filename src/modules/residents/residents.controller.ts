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
  AllocateBedDto,
  CheckoutResidentDto,
  CreateBookingDto,
  CreateResidentDto,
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
  @ApiOperation({
    summary: 'List residents with current bed/room allocation',
    description:
      'Required permission: `resident.view`. Scoped to authorized properties.',
  })
  listResidents(
    @CurrentTenant() tenant: TenantContext,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.residentsService.listResidents(tenant, propertyId);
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
}
