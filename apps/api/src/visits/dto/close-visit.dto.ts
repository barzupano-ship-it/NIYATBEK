import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CloseVisitDto {
  @IsOptional()
  @IsString()
  @MinLength(4)
  @MaxLength(64)
  cardUid?: string;

  @IsOptional()
  @IsBoolean()
  lostCard?: boolean;
}
