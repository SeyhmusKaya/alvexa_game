import { IsString, IsOptional, IsInt, Min, Max, MinLength, MaxLength } from 'class-validator';

export class SendEmojiDto {
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  roomId: string;

  // 0..N arasi sabit emoji id; client/server ayni sirayi kullanir
  @IsInt()
  @Min(0)
  @Max(99)
  emojiId: number;

  @IsOptional()
  @IsString()
  userId?: string;
}
