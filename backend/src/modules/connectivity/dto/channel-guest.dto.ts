import { BadRequestException } from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';

export class ChannelGuestDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(500)
  fullName!: string;

  @IsIn(['ADULT', 'CHILD', 'INFANT'])
  category!: 'ADULT' | 'CHILD' | 'INFANT';

  @IsBoolean()
  occupiesPlace!: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  adultIndex?: number;
}

// Индекс относится только к составу этой брони. Чужих идентификаторов в PMS нет.
export function validateChannelGuests(guests?: ChannelGuestDto[]) {
  if (!guests?.length) return;
  for (const guest of guests) {
    if ((!guest.occupiesPlace && guest.category !== 'INFANT') ||
        (guest.adultIndex != null && (guest.category !== 'INFANT' || guests[guest.adultIndex]?.category !== 'ADULT')) ||
        (!guest.occupiesPlace && guest.adultIndex == null)) {
      throw new BadRequestException('Invalid reservation guest or accompanying adult');
    }
  }
}
