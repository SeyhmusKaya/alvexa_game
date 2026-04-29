import { IsString, IsOptional, IsBoolean, IsObject, IsNumber, IsIn, MaxLength, MinLength } from 'class-validator';
import { Type } from 'class-transformer';

export class RoomSettingsDto {
  @IsOptional()
  @IsString()
  betAmount?: string;

  @IsOptional()
  @IsIn(['Standard', 'Medium', 'Ultra', 'Ultra+', 'Luxury'])
  gameMode?: string;

  @IsOptional()
  @IsBoolean()
  isCoop?: boolean;

  @IsOptional()
  @IsBoolean()
  isAssisted?: boolean;

  @IsOptional()
  @IsBoolean()
  isFolded?: boolean;

  @IsOptional()
  @IsNumber()
  totalRounds?: number;
}

export class JoinRoomDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  roomId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(30)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  userId?: string;

  @IsOptional()
  @IsObject()
  @Type(() => RoomSettingsDto)
  roomSettings?: RoomSettingsDto;

  @IsOptional()
  @IsBoolean()
  autoStart?: boolean;
}
