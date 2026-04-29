import { IsString, IsArray, IsOptional, ArrayMinSize, ArrayMaxSize, MinLength, MaxLength } from 'class-validator';

export class OpenPairsDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  roomId: string;

  // Her eleman OkeyTile[] (2 taslik cift) — istemci tile objelerini gonderir
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(13)
  pairs: any[][];

  @IsOptional()
  @IsString()
  @MaxLength(100)
  userId?: string;
}
