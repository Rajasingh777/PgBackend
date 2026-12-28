import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';

@ApiTags('Metadata (Dynamic Dropdowns)')
@Controller('metadata')
export class MetadataController {
  @Public()
  @Get('options')
  @ApiOperation({
    summary: 'Get all schema-backed enum & dropdown options',
    description:
      'Returns all valid PostgreSQL CHECK-constraint enum values so Frontend/Mobile dropdowns never hardcode options.',
  })
  getOptions() {
    return {
      propertyTypes: [
        { value: 'BOYS_PG', label: 'Boys PG' },
        { value: 'GIRLS_PG', label: 'Girls PG' },
        { value: 'COLIVING', label: 'Co-Living' },
        { value: 'HOSTEL', label: 'Hostel' },
        { value: 'RENTAL_FLAT', label: 'Managed Rental Flat' },
        { value: 'STUDENT', label: 'Student Accommodation' },
        { value: 'PROFESSIONAL', label: 'Working Professionals' },
      ],
      propertyStatuses: ['ACTIVE', 'INACTIVE', 'ARCHIVED'],
      roomStatuses: ['ACTIVE', 'MAINTENANCE', 'RETIRED'],
      bedStatuses: ['ACTIVE', 'BLOCKED', 'MAINTENANCE', 'RETIRED'],
      residentStatuses: [
        'ENQUIRY',
        'BOOKED',
        'ACTIVE',
        'NOTICE',
        'CHECKOUT_PENDING',
        'CHECKED_OUT',
        'ARCHIVED',
      ],
      bookingStatuses: ['PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED', 'CONVERTED'],
      allocationStatuses: ['HELD', 'ACTIVE', 'ENDED', 'CANCELLED'],
      billingScopes: [
        { value: 'RESIDENT', label: 'Resident-wise' },
        { value: 'ROOM', label: 'Room-wise' },
      ],
      feeFrequencies: ['ONE_TIME', 'MONTHLY', 'QUARTERLY', 'YEARLY'],
      paymentMethods: ['GATEWAY', 'CASH', 'UPI', 'BANK', 'CHEQUE'],
      depositTxnTypes: ['COLLECT', 'DEDUCT', 'REFUND'],
      complaintCategories: [
        'WIFI',
        'ELECTRICITY',
        'PLUMBING',
        'AC',
        'WATER',
        'FURNITURE',
        'HOUSEKEEPING',
        'LAUNDRY',
        'FOOD',
        'SECURITY',
        'PEST_CONTROL',
        'OTHER',
      ],
      complaintPriorities: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'],
      complaintStatuses: [
        'CREATED',
        'ASSIGNED',
        'ACCEPTED',
        'IN_PROGRESS',
        'RESOLVED',
        'CLOSED',
        'REOPENED',
        'REJECTED',
      ],
      gatePassStatuses: [
        'REQUESTED',
        'APPROVED',
        'REJECTED',
        'EXITED',
        'RETURNED',
        'CANCELLED',
      ],
      laundryStatuses: [
        'REQUESTED',
        'PICKED',
        'WASHING',
        'READY',
        'DELIVERED',
        'CANCELLED',
      ],
      housekeepingStatuses: ['PENDING', 'IN_PROGRESS', 'DONE', 'SKIPPED'],
      mealTypes: ['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER'],
      stockTxnTypes: ['PURCHASE', 'CONSUMPTION', 'WASTAGE', 'ADJUSTMENT'],
      attendanceStatuses: ['PRESENT', 'ABSENT', 'HALF_DAY', 'LEAVE'],
      meterTypes: ['ELECTRICITY', 'WATER'],
      electricitySplitModes: ['ROOM_INVOICE', 'RESIDENT_SHARES'],
      subscriptionStatuses: [
        'TRIAL',
        'ACTIVE',
        'PAST_DUE',
        'GRACE_PERIOD',
        'RESTRICTED',
        'SUSPENDED',
        'CANCELLED',
        'EXPIRED',
      ],
      notificationChannels: ['PUSH', 'EMAIL', 'SMS', 'WHATSAPP'],
    };
  }
}
