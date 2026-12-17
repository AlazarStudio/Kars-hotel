import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsUUID, Max, Min } from 'class-validator';

/**
 * Массовая правка кроватей у нескольких номеров (17.12.2026, запрос заказчицы:
 * «менять сразу несколько номеров»). Значения применяются ко всем выбранным
 * номерам одинаково; номер и категория не меняются. Предел пачки тот же, что
 * у создания и удаления в архив.
 */
export class UpdateRoomsBedsDto {
  @ApiProperty({ type: [String], description: 'id номеров, от 1 до 200' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  ids!: string[];

  @ApiProperty({ description: 'Односпальных кроватей' })
  @IsInt()
  @Min(0)
  @Max(20)
  singleBeds!: number;

  @ApiProperty({ description: 'Двуспальных кроватей' })
  @IsInt()
  @Min(0)
  @Max(20)
  doubleBeds!: number;

  @ApiProperty({ description: 'Диванов' })
  @IsInt()
  @Min(0)
  @Max(20)
  sofas!: number;

  @ApiProperty({ description: 'Доп. кроватей' })
  @IsInt()
  @Min(0)
  @Max(20)
  extraBeds!: number;
}
