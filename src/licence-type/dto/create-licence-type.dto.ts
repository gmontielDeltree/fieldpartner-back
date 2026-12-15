import { IsString, IsNotEmpty, IsOptional, IsInt, Min } from 'class-validator';

export class CreateLicenceTypeDto {
  @IsString()
  @IsNotEmpty()
  label: string;

  @IsOptional()
  @IsString()
  description?: string;

  /**
   * System (product) the licence type belongs to: the `id` of a row of `/systems`. Not a UUID
   * (the seed uses `sys-basic`…); one that does not exist is a 400 INVALID_REFERENCE (FK).
   */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  systemId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  maximumUnitAllowed?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  allowedUsersCount?: number;
}
