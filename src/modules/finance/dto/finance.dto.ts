import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateFeeTypeDto {
  @ApiProperty({ example: 'RENT' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Monthly Rent' })
  @IsString()
  @IsNotEmpty()
  name!: string;
}

export class CreateFeePlanDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  feeTypeId!: string;

  @ApiProperty({ example: 'Twin AC Monthly Rent' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ example: 9500 })
  @IsNumber()
  @Min(0)
  amount!: number;

  @ApiProperty({ enum: ['ONE_TIME', 'MONTHLY', 'QUARTERLY', 'YEARLY'] })
  @IsIn(['ONE_TIME', 'MONTHLY', 'QUARTERLY', 'YEARLY'])
  frequency!: string;
}

export class InvoiceItemInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  feeTypeId!: string;

  @ApiProperty({ example: 'January 2027 Rent' })
  @IsString()
  @IsNotEmpty()
  description!: string;

  @ApiProperty({ example: 1 })
  @IsNumber()
  @Min(0.0001)
  quantity!: number;

  @ApiProperty({ example: 9500 })
  @IsNumber()
  unitRate!: number;

  @ApiProperty({ example: 9500, description: 'Negative allowed for discount lines' })
  @IsNumber()
  amount!: number;
}

export class CreateInvoiceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({
    enum: ['RESIDENT', 'ROOM'],
    description: 'ERD Decision: Dual-scope billing (RESIDENT or ROOM)',
  })
  @IsIn(['RESIDENT', 'ROOM'])
  billingScope!: 'RESIDENT' | 'ROOM';

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  residentId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  roomId?: string;

  @ApiProperty({ example: 'INV-2027-0001' })
  @IsString()
  @IsNotEmpty()
  invoiceNo!: string;

  @ApiPropertyOptional({ example: 'rent:res_01:2027-01' })
  @IsOptional()
  @IsString()
  billingKey?: string;

  @ApiPropertyOptional({ example: '2027-01-01' })
  @IsOptional()
  @IsDateString()
  periodStart?: string;

  @ApiPropertyOptional({ example: '2027-01-31' })
  @IsOptional()
  @IsDateString()
  periodEnd?: string;

  @ApiProperty({ example: '2027-01-01' })
  @IsDateString()
  issueDate!: string;

  @ApiProperty({ example: '2027-01-05' })
  @IsDateString()
  dueDate!: string;

  @ApiProperty({ type: [InvoiceItemInputDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemInputDto)
  items!: InvoiceItemInputDto[];
}

export class RecordPaymentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  propertyId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  residentId!: string;

  @ApiProperty({ example: 9500 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiProperty({ enum: ['GATEWAY', 'CASH', 'UPI', 'BANK', 'CHEQUE'] })
  @IsIn(['GATEWAY', 'CASH', 'UPI', 'BANK', 'CHEQUE'])
  method!: string;

  @ApiPropertyOptional({ example: 'razorpay' })
  @IsOptional()
  @IsString()
  gateway?: string;

  @ApiPropertyOptional({ example: 'pay_Q123456' })
  @IsOptional()
  @IsString()
  gatewayPaymentId?: string;

  @ApiProperty({ example: 'idem-pay-2027-01-001' })
  @IsString()
  @IsNotEmpty()
  idempotencyKey!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Optional invoice to auto-allocate' })
  @IsOptional()
  @IsUUID()
  invoiceId?: string;
}

export class CreateRefundDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  paymentId!: string;

  @ApiProperty({ example: 1000 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiProperty({ example: 'Duplicate excess payment refund' })
  @IsString()
  @IsNotEmpty()
  reason!: string;

  @ApiProperty({ example: 'idem-refund-001' })
  @IsString()
  @IsNotEmpty()
  idempotencyKey!: string;
}

export class CreateCreditNoteDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  invoiceId!: string;

  @ApiProperty({ example: 'CN-2027-001' })
  @IsString()
  @IsNotEmpty()
  noteNo!: string;

  @ApiProperty({ example: 500 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiProperty({ example: 'Goodwill discount adjustment' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class DepositTransactionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  residentId!: string;

  @ApiPropertyOptional({ example: 10000, description: 'Used when creating deposit account' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  requiredAmount?: number;

  @ApiProperty({ enum: ['COLLECT', 'DEDUCT', 'REFUND'] })
  @IsIn(['COLLECT', 'DEDUCT', 'REFUND'])
  txnType!: 'COLLECT' | 'DEDUCT' | 'REFUND';

  @ApiProperty({ example: 10000 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiPropertyOptional({ example: 'Initial security deposit collected' })
  @IsOptional()
  @IsString()
  note?: string;

  @ApiProperty({ example: 'idem-dep-001' })
  @IsString()
  @IsNotEmpty()
  idempotencyKey!: string;
}
