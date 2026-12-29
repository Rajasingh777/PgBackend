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

export class CreateVendorDto {
  @ApiProperty({ example: 'Noida Electricals' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: '+919811113333' })
  @IsOptional()
  @IsString()
  phone?: string;
}

export class UpdateVendorDto {
  @ApiPropertyOptional({ example: 'Noida Electricals & Hardware' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({ example: '+919811113344' })
  @IsOptional()
  @IsString()
  phone?: string;
}

export class CreateExpenseCategoryDto {
  @ApiProperty({ example: 'Electricity' })
  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class CreateExpenseDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  categoryId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  vendorId?: string;

  @ApiProperty({ example: 4500 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiProperty({ example: '2027-01-10' })
  @IsDateString()
  expenseDate!: string;

  @ApiPropertyOptional({ example: 'DG Diesel refill' })
  @IsOptional()
  @IsString()
  description?: string;
}

export class ApproveExpenseDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsIn(['APPROVED', 'REJECTED'])
  approvalStatus!: 'APPROVED' | 'REJECTED';
}

export class RecordVendorPaymentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  expenseId!: string;

  @ApiProperty({ example: 4500 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiProperty({ example: '2027-01-11' })
  @IsDateString()
  paidOn!: string;

  @ApiPropertyOptional({ example: 'UPI-REF-9911' })
  @IsOptional()
  @IsString()
  reference?: string;

  @ApiProperty({ example: 'idem-vp-001' })
  @IsString()
  @IsNotEmpty()
  idempotencyKey!: string;
}
