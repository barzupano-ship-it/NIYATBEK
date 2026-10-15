import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export class CreateBraceletDto {
  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9-]{1,31}$/, { message: 'Номер: буквы, цифры и дефис, от 2 до 32 символов' })
  number!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  uid?: string;

  @IsString()
  tariffId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24 * 60)
  customDurationMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  customPrice?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;
}
