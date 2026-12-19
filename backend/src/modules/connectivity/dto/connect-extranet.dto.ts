import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';

class ExternalCategoryDto {
  @IsString() @Length(1, 100) id!: string;
  @IsString() @Length(1, 300) name!: string;
}

// Отдельная команда без паролей, локальных номеров и управления видимостью.
export class ConnectExtranetDto {
  @Matches(/^[0-9]{1,32}$/) propertyId!: string;
  @IsString() @Length(1, 250) @Matches(/\S/) name!: string;
  @IsString() @Length(1, 200) @Matches(/\S/) city!: string;
  @IsString() @Length(1, 1000) @Matches(/\S/) address!: string;
  @IsOptional() @IsString() @Length(0, 250) phone?: string;
  @IsOptional() @IsString() @Length(0, 320) email?: string;
  @IsOptional() @IsString() @Length(0, 50000) description?: string;
  @IsOptional() @IsInt() @Min(1) @Max(5) stars?: number;
  @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => ExternalCategoryDto)
  categories!: ExternalCategoryDto[];
}
