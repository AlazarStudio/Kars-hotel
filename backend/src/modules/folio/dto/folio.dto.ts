import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AddChargeDto {
  @ApiProperty({ enum: ['ROOM', 'MEAL', 'ANCILLARY', 'PENALTY', 'MANUAL'] })
  @IsEnum(['ROOM', 'MEAL', 'ANCILLARY', 'PENALTY', 'MANUAL'])
  type!: string;

  @ApiProperty({ example: 'Проживание 2 ночи' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  description!: string;

  @ApiProperty({ example: 2 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999999.99)
  quantity!: number;

  @ApiProperty({ example: 5000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999.99)
  unitPrice!: number;
}

export class AddPaymentDto {
  @ApiProperty({ enum: ['CASH', 'CARD', 'BANK_TRANSFER', 'OTA_PASSTHRU'] })
  @IsEnum(['CASH', 'CARD', 'BANK_TRANSFER', 'OTA_PASSTHRU'])
  method!: string;

  @ApiProperty({ example: 10000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999.99)
  amount!: number;

  @ApiPropertyOptional({ enum: ['PAYMENT', 'DEPOSIT', 'REFUND'] })
  @IsOptional()
  @IsEnum(['PAYMENT', 'DEPOSIT', 'REFUND'])
  type?: string;

  @ApiPropertyOptional({ example: 'Наличные на стойке' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @ApiPropertyOptional({ description: 'Stable UUID for safe payment retries' })
  @IsOptional()
  @IsUUID()
  requestId?: string;
}
