import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

export class CreateResidentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ example: 'Aman Gupta' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiProperty({ example: '+919876543210' })
  @IsString()
  @IsNotEmpty()
  phone!: string;

  @ApiPropertyOptional({ example: 'aman@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '2001-05-14' })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: 'Rajesh Gupta' })
  @IsOptional()
  @IsString()
  guardianName?: string;

  @ApiPropertyOptional({ example: '+919811110000' })
  @IsOptional()
  @IsString()
  guardianPhone?: string;

  @ApiPropertyOptional({ example: 'Software Engineer' })
  @IsOptional()
  @IsString()
  occupation?: string;

  @ApiPropertyOptional({ example: 'TCS Noida' })
  @IsOptional()
  @IsString()
  employerOrCollege?: string;
}

export class UpdateResidentStatusDto {
  @ApiProperty({
    enum: [
      'ENQUIRY',
      'BOOKED',
      'ACTIVE',
      'NOTICE',
      'CHECKOUT_PENDING',
      'CHECKED_OUT',
      'ARCHIVED',
    ],
  })
  @IsIn([
    'ENQUIRY',
    'BOOKED',
    'ACTIVE',
    'NOTICE',
    'CHECKOUT_PENDING',
    'CHECKED_OUT',
    'ARCHIVED',
  ])
  status!: string;
}

export class CreateBookingDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  residentId!: string;

  @ApiProperty({ format: 'uuid', description: 'Bed-wise booking target' })
  @IsUUID()
  bedId!: string;

  @ApiProperty({ example: '2027-01-01' })
  @IsDateString()
  expectedCheckIn!: string;

  @ApiPropertyOptional({ example: '2027-12-31' })
  @IsOptional()
  @IsDateString()
  expectedCheckOut?: string;
}

export class AllocateBedDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  residentId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  bedId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  bookingId?: string;

  @ApiProperty({ example: '2027-01-01' })
  @IsDateString()
  startDate!: string;

  @ApiPropertyOptional({ example: '2027-12-31' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiProperty({ enum: ['HELD', 'ACTIVE'], default: 'ACTIVE' })
  @IsIn(['HELD', 'ACTIVE'])
  status!: string;

  @ApiPropertyOptional({ example: '2027-01-02T12:00:00Z' })
  @IsOptional()
  @IsDateString()
  holdExpiresAt?: string;
}

export class CheckoutResidentDto {
  @ApiProperty({ example: '2027-06-30' })
  @IsDateString()
  endDate!: string;

  @ApiPropertyOptional({ example: 0, minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  damageCharges?: number;
}

export class AddResidentDocumentDto {
  @ApiProperty({ example: 'AADHAAR' })
  @IsString()
  @IsNotEmpty()
  documentType!: string;

  @ApiPropertyOptional({ example: 'XXXX-XXXX-4321' })
  @IsOptional()
  @IsString()
  maskedNumber?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  attachmentId!: string;
}

export class CreateAgreementDto {
  @ApiProperty({ example: '2027-01-01' })
  @IsDateString()
  startDate!: string;

  @ApiPropertyOptional({ example: '2027-12-31' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  attachmentId?: string;
}

export class UpdateBookingStatusDto {
  @ApiProperty({ enum: ['PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED'] })
  @IsIn(['PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED'])
  status!: string;
}

export class TransferBedDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  residentId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  newBedId!: string;

  @ApiProperty({ example: '2027-02-01' })
  @IsDateString()
  transferDate!: string;
}
