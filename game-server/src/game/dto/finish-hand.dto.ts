import { IsString, IsInt, IsOptional, Min, Max, MinLength, MaxLength } from 'class-validator';

export class FinishHandDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  roomId: string;

  @IsInt()
  @Min(1)
  @Max(106)
  tileId: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  userId?: string;
}
