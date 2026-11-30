import { Type } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PaymentMethod } from '@prisma/client';

export class SellTicketDto {
  @IsString()
  tariffId!: string;

  @IsEnum(PaymentMethod, { message: 'Укажите способ оплаты' })
  paymentMethod!: PaymentMethod;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(1 / 60)
  @Max(1440)
  customDurationMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  customPrice?: number;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  guestName!: string;

  @IsOptional()
  @IsString()
  @MinLength(4)
  @MaxLength(64)
  cardUid?: string;
}
