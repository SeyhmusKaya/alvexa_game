import {
  IsString,
  IsInt,
  IsOptional,
  IsIn,
  IsBoolean,
  Min,
  Max,
  MinLength,
  MaxLength,
} from 'class-validator';

export class ProcessTileDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  roomId: string;

  @IsInt()
  @Min(1)
  @Max(106)
  tileId: number;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  targetPlayerId: string;

  @IsInt()
  @Min(0)
  @Max(20)
  targetSetIndex: number;

  @IsOptional()
  @IsIn(['start', 'end'])
  position?: 'start' | 'end';

  /** ISLE butonu ile toplu islem — undo kapali */
  @IsOptional()
  @IsBoolean()
  batch?: boolean;

  @IsOptional()
  @IsString()
  userId?: string;
}
