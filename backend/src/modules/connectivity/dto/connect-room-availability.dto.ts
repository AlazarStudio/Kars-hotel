import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsDateString, IsUUID, Matches, ValidateIf } from 'class-validator';

const HOTEL_DATE = /^(?!0000)\d{4}-\d{2}-\d{2}$/;

export class ConnectRoomAvailabilityDto {
  @ApiProperty({ format: 'date' })
  @Matches(HOTEL_DATE)
  @IsDateString({ strict: true })
  checkIn!: string;

  @ApiProperty({ format: 'date' })
  @Matches(HOTEL_DATE)
  @IsDateString({ strict: true })
  checkOut!: string;

  @ApiPropertyOptional({ type: 'array', items: { type: 'string', format: 'uuid' } })
  @ValidateIf((_dto, value) => value !== undefined)
  @IsArray()
  @IsUUID(undefined, { each: true })
  excludeReservationIds?: string[];
}
