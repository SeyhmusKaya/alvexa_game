import { IsString, IsOptional, MinLength, MaxLength } from 'class-validator';

export class ChatMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  roomId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  message: string;

  @IsOptional()
  @IsString()
  userId?: string;
}
