import { Type } from 'class-transformer';
import { ChannelGuestDto } from './channel-guest.dto';
import {
  ArrayMaxSize,
  IsArray,
  ValidateNested,
  IsDateString,
  IsIn,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  Length,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  FLIGHT_MAX,
  LOCAL_DATE_TIME,
  LOCAL_DATE_TIME_MESSAGE,
} from '../../reservations/stay-times';

/**
 * Book a room in a CATEGORY. The partner may pin a specific physical room via
 * `roomId` (chosen from the availability room list); when omitted, the
 * connectivity layer auto-picks any free room in the category.
 */
export class ConnectCreateReservationDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => ChannelGuestDto)
  channelGuests?: ChannelGuestDto[];

  @ApiProperty({ format: 'uuid', description: 'Room category (PMS roomType) id' })
  @IsUUID()
  categoryId!: string;

  /** Specific physical room chosen by the partner; auto-assigned when omitted. */
  @ApiPropertyOptional({ format: 'uuid', description: 'Specific room id to book' })
  @IsOptional()
  @IsUUID()
  roomId?: string;

  /** Chosen rate plan (PMS ratePlan id). When set, the stay is priced by this plan. */
  @ApiPropertyOptional({ format: 'uuid', description: 'Chosen rate plan id' })
  @IsOptional()
  @IsUUID()
  ratePlanId?: string;

  @ApiProperty({ example: '2026-07-01' })
  @IsDateString()
  checkIn!: string;

  @ApiProperty({ example: '2026-07-05' })
  @IsDateString()
  checkOut!: string;

  @ApiProperty({ example: 'Иван Иванов' })
  @IsString()
  @IsNotEmpty()
  guestName!: string;

  @ApiPropertyOptional({ example: '+7 999 123 45 67' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 'ivan@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  adults!: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  children?: number;

  /** Partner-side reference (e.g. the Avia request id) for cross-system tracing. */
  @ApiPropertyOptional({ description: "Partner's own reference id" })
  @IsOptional()
  @IsString()
  operatorRef?: string;

  @ApiPropertyOptional({ example: 'Late arrival ~23:00' })
  @IsOptional()
  @IsString()
  comment?: string;

  /**
   * Вид брони (29.09.2026): экипаж (эстафета, командировка) или сбойный рейс.
   * Договоры гостиниц требуют его в заявке, и цена у них своя.
   */
  @ApiPropertyOptional({ enum: ['CREW', 'DISRUPTION'] })
  @IsOptional()
  @IsIn(['CREW', 'DISRUPTION'])
  guestKind?: 'CREW' | 'DISRUPTION';

  /* Юрлицо партнёра и заказчик (29.09.2026) — по ним проверяется, что
     корпоративный тариф брони подходит; коды из справочника партнёра. */
  @ApiPropertyOptional({ description: 'Код юрлица партнёра' })
  @IsOptional()
  @IsString()
  @Length(1, 64)
  account?: string;

  @ApiPropertyOptional({ description: 'Код заказчика партнёра (авиакомпании)' })
  @IsOptional()
  @IsString()
  @Length(1, 64)
  customer?: string;

  /* Прилёт и отъезд по заявке и рейс (24.10.2026) — reservations/stay-times.ts.
     Нет поля — время неизвестно. */
  @ApiPropertyOptional({
    example: '2026-10-22T02:00',
    description: 'Прилёт по заявке, местное время без пояса',
  })
  @IsOptional()
  @Matches(LOCAL_DATE_TIME, { message: LOCAL_DATE_TIME_MESSAGE })
  arrivalAt?: string;

  @ApiPropertyOptional({
    example: '2026-10-24T10:40',
    description: 'Отъезд по заявке, местное время без пояса',
  })
  @IsOptional()
  @Matches(LOCAL_DATE_TIME, { message: LOCAL_DATE_TIME_MESSAGE })
  departureAt?: string;

  @ApiPropertyOptional({ example: 'S7 178', description: 'Рейс по заявке' })
  @IsOptional()
  @IsString()
  @MaxLength(FLIGHT_MAX)
  flight?: string;
}
