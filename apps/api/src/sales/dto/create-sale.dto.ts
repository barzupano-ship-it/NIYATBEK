import { Type } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { PaymentMethod } from '@prisma/client';

export class CreateSaleDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Сумма продажи должна быть больше нуля' })
  amount!: number;

  @IsEnum(PaymentMethod, { message: 'Укажите способ оплаты' })
  paymentMethod!: PaymentMethod;

  @IsOptional()
  @IsString()
  braceletId?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  description?: string;
}
