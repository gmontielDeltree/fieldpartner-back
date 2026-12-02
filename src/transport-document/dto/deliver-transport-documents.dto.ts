import { ArrayMaxSize, ArrayMinSize, IsArray, IsNotEmpty, IsString, MaxLength } from 'class-validator';

/**
 * Documents that a deposit certificate includes: they become DELIVERED together, or none
 * (one already delivered → 409). Until the certificates move to the back (KAN-73 phase 4).
 */
export class DeliverTransportDocumentsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  ids: string[];
}
