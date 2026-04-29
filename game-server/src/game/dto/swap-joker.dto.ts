import { IsString, IsInt, IsOptional, Min, Max, MinLength, MaxLength } from 'class-validator';

export class SwapJokerDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  roomId: string;

  @IsInt()
  @Min(1)
  @Max(106)
  replacementTileId: number;

  @IsInt()
  @Min(0)
  @Max(3)
  targetPlayerIndex: number;

  @IsInt()
  @Min(0)
  @Max(30)
  targetSetIndex: number;

  @IsOptional()
  @IsString()
  userId?: string;
}
