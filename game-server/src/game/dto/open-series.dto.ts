import { IsString, IsArray, IsOptional, ArrayMinSize, ArrayMaxSize, MinLength, MaxLength } from 'class-validator';

/**
 * Sets = Array<OkeyTile[]>.
 * Ilk katman (dis array) class-validator ile, ic katman (tile[]) game.logic.isValidSeries ile dogrulanir.
 * Nested Array<Array<Object>> validation class-validator'da desteklenmez; tile identitesi
 * hand lookup'u sirasinda zaten dogrulanir.
 */
export class OpenSeriesDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  roomId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(14)
  sets: any[][];

  @IsOptional()
  @IsString()
  @MaxLength(100)
  userId?: string;
}
