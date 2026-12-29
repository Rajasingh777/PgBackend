import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

export class CreateComplaintDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  residentId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @ApiProperty({ example: 'WIFI' })
  @IsString()
  @IsNotEmpty()
  category!: string;

  @ApiProperty({ example: 'Slow Wi-Fi on 2nd floor' })
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'], default: 'MEDIUM' })
  @IsOptional()
  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
  priority?: string;
}

export class UpdateComplaintStatusDto {
  @ApiProperty({
    enum: [
      'CREATED',
      'ASSIGNED',
      'ACCEPTED',
      'IN_PROGRESS',
      'RESOLVED',
      'CLOSED',
      'REOPENED',
      'REJECTED',
    ],
  })
  @IsIn([
    'CREATED',
    'ASSIGNED',
    'ACCEPTED',
    'IN_PROGRESS',
    'RESOLVED',
    'CLOSED',
    'REOPENED',
    'REJECTED',
  ])
  status!: string;

  @ApiProperty({ example: 'Technician dispatched' })
  @IsString()
  @IsNotEmpty()
  comment!: string;
}

export class CreateGatePassDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  residentId!: string;

  @ApiProperty({ example: 'Weekend home visit' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiProperty({ example: '2027-01-15T18:00:00Z' })
  @IsDateString()
  exitAt!: string;

  @ApiProperty({ example: '2027-01-17T20:00:00Z' })
  @IsDateString()
  expectedReturnAt!: string;
}

export class UpdateGatePassStatusDto {
  @ApiProperty({
    enum: ['APPROVED', 'REJECTED', 'EXITED', 'RETURNED', 'CANCELLED'],
  })
  @IsIn(['APPROVED', 'REJECTED', 'EXITED', 'RETURNED', 'CANCELLED'])
  status!: string;
}

export class LogVisitorDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  residentId!: string;

  @ApiProperty({ example: 'Suresh Kumar' })
  @IsString()
  @IsNotEmpty()
  visitorName!: string;

  @ApiPropertyOptional({ example: '+919811114444' })
  @IsOptional()
  @IsString()
  visitorPhone?: string;

  @ApiPropertyOptional({ example: 'Parent visit' })
  @IsOptional()
  @IsString()
  purpose?: string;
}

export class CreateAssetDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @ApiProperty({ example: 'Air Conditioner' })
  @IsString()
  @IsNotEmpty()
  categoryName!: string;

  @ApiProperty({ example: 'AST-AC-001' })
  @IsString()
  @IsNotEmpty()
  assetCode!: string;

  @ApiProperty({ example: 'Daikin 1.5T Split AC' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 38000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  purchaseCost?: number;
}

export class CreateMeterReadingDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  meterId!: string;

  @ApiProperty({ example: '2027-01-01', description: 'First day of billing month' })
  @IsDateString()
  billingMonth!: string;

  @ApiProperty({ example: 1200 })
  @IsNumber()
  @Min(0)
  previousReading!: number;

  @ApiProperty({ example: 1350 })
  @IsNumber()
  @Min(0)
  currentReading!: number;
}

export class CreateMessMenuDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ example: '2027-01-10' })
  @IsDateString()
  menuDate!: string;

  @ApiProperty({ enum: ['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER'] })
  @IsIn(['BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER'])
  meal!: string;

  @ApiProperty({ example: 'Poha, Chai, Boiled Egg' })
  @IsString()
  @IsNotEmpty()
  items!: string;
}

export class CreateEmployeeDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Optional link to tenant_memberships' })
  @IsOptional()
  @IsUUID()
  membershipId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Job designation UUID' })
  @IsOptional()
  @IsUUID()
  designationId?: string;

  @ApiProperty({ example: 'EMP-001' })
  @IsString()
  @IsNotEmpty()
  employeeCode!: string;

  @ApiProperty({ example: 'Ramesh Yadav' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiPropertyOptional({ example: '+919811115555' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: '2027-01-01' })
  @IsOptional()
  @IsDateString()
  joinedOn?: string;

  @ApiPropertyOptional({ example: 18000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlySalary?: number;
}

export class MarkAttendanceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  employeeId!: string;

  @ApiProperty({ example: '2027-01-10' })
  @IsDateString()
  workDate!: string;

  @ApiProperty({ enum: ['PRESENT', 'ABSENT', 'HALF_DAY', 'LEAVE'] })
  @IsIn(['PRESENT', 'ABSENT', 'HALF_DAY', 'LEAVE'])
  status!: string;
}

export class CreateHousekeepingTaskDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @ApiProperty({ example: 'Deep clean Room 101' })
  @IsString()
  @IsNotEmpty()
  taskName!: string;

  @ApiProperty({ example: '2027-01-10T10:00:00Z' })
  @IsDateString()
  scheduledAt!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  assignedTo?: string;
}

export class CreateLaundryRequestDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  residentId!: string;

  @ApiProperty({ example: [{ item: 'Shirt', qty: 3 }] })
  items!: unknown[];

  @ApiPropertyOptional({ example: 150 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  charge?: number;
}

export class CreateKitchenItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ example: 'Basmati Rice' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 'kg' })
  @IsString()
  @IsNotEmpty()
  unit!: string;
}

export class CreateStockTxnDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  itemId!: string;

  @ApiProperty({ enum: ['PURCHASE', 'CONSUMPTION', 'WASTAGE', 'ADJUSTMENT'] })
  @IsIn(['PURCHASE', 'CONSUMPTION', 'WASTAGE', 'ADJUSTMENT'])
  txnType!: 'PURCHASE' | 'CONSUMPTION' | 'WASTAGE' | 'ADJUSTMENT';

  @ApiProperty({ example: 25, description: 'Positive for PURCHASE, negative for CONSUMPTION/WASTAGE' })
  @IsNumber()
  quantity!: number;

  @ApiPropertyOptional({ example: 90 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  unitCost?: number;
}

export class CreateUtilityMeterDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @ApiProperty({ enum: ['ELECTRICITY', 'WATER'] })
  @IsIn(['ELECTRICITY', 'WATER'])
  meterType!: string;

  @ApiProperty({ example: 'MTR-101-A' })
  @IsString()
  @IsNotEmpty()
  meterNumber!: string;

  @ApiProperty({ example: '2027-01-01' })
  @IsDateString()
  installedOn!: string;
}

export class CreateElectricityRateDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ example: '2027-01-01' })
  @IsDateString()
  effectiveMonth!: string;

  @ApiProperty({ example: 9.5 })
  @IsNumber()
  @Min(0)
  ratePerUnit!: number;
}

export class CreateLeaveRequestDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  employeeId!: string;

  @ApiProperty({ example: '2027-01-12' })
  @IsDateString()
  fromDate!: string;

  @ApiProperty({ example: '2027-01-14' })
  @IsDateString()
  toDate!: string;

  @ApiPropertyOptional({ example: 'Family function' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class CreateAssetRepairDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  assetId!: string;

  @ApiProperty({ example: 'AC gas refill and compressor check' })
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiPropertyOptional({ example: 2500 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  estimate?: number;
}

export class GenerateElectricityBillDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  roomId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  readingId!: string;

  @ApiProperty({ enum: ['ROOM_INVOICE', 'RESIDENT_SHARES'] })
  @IsIn(['ROOM_INVOICE', 'RESIDENT_SHARES'])
  splitMode!: 'ROOM_INVOICE' | 'RESIDENT_SHARES';

  @ApiProperty({ example: '2027-01-05' })
  @IsDateString()
  dueDate!: string;
}
