import { applyDecorators } from '@nestjs/common';
import { IsDateString, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export const NUMBER = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 };

/** Optional free text, empty → null. */
export const OptText = (max = 300) => applyDecorators(IsOptional(), IsString(), MaxLength(max));
/** Optional id of another record (validated against the account in the business). */
export const OptId = () => applyDecorators(IsOptional(), IsString(), MaxLength(100));
/** Required id. */
export const ReqId = () => applyDecorators(IsString(), IsNotEmpty(), MaxLength(100));
/** Optional non-negative number. */
export const OptNumber = () => applyDecorators(IsOptional(), IsNumber(NUMBER), Min(0));
/** Optional number that can be negative (temperatures). */
export const OptSignedNumber = () => applyDecorators(IsOptional(), IsNumber(NUMBER));
/** Optional `YYYY-MM-DD`. */
export const OptDate = () => applyDecorators(IsOptional(), IsDateString({ strict: true }));
