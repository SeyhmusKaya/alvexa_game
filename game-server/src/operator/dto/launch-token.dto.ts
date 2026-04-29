import { IsString, IsInt, IsOptional, IsUUID, Min, MaxLength, MinLength } from 'class-validator';

export class CreateLaunchTokenDto {
  @IsUUID()
  operatorId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  operatorPlayerId: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  initialBalance?: number;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  currency?: string;
}
