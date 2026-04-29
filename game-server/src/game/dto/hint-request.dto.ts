import { IsString, IsOptional, MinLength, MaxLength } from 'class-validator';

export class HintRequestDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  roomId: string;

  @IsOptional()
  @IsString()
  userId?: string;
}
