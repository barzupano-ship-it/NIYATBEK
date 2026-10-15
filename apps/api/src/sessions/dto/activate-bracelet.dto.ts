import { IsOptional, IsString } from 'class-validator';

export class ActivateBraceletDto {
  @IsOptional()
  @IsString()
  saleId?: string;
}
