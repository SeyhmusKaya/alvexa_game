import { IsString, MinLength, MaxLength } from 'class-validator';

export class RefreshDto {
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  refreshToken: string;
}
