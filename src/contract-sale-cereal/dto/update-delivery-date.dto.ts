import { IsBoolean, IsNumber, IsOptional, Min } from 'class-validator';

/** The delivery tracking screen: what was delivered on a date and whether it is done. */
export class UpdateDeliveryDateDto {
  /** Null clears it. */
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 })
  @Min(0)
  deliveredKg?: number | null;

  @IsOptional()
  @IsBoolean()
  isCompleted?: boolean;
}
