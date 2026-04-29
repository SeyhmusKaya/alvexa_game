import { IsString, IsOptional, IsNumber, IsUrl, Min, Max, MinLength, MaxLength, Matches } from 'class-validator';

export class CreateOperatorDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @Matches(/^[a-z0-9_-]+$/, { message: 'slug sadece kucuk harf, rakam, _ ve - icerebilir' })
  slug: string;

  @IsOptional()
  @IsUrl({ require_tld: false }, { message: 'walletEndpoint gecerli bir URL olmali' })
  @MaxLength(500)
  walletEndpoint?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  commissionRate?: number;
}
