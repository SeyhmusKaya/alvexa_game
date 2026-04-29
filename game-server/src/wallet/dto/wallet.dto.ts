import { IsString, IsInt, IsOptional, Min, Max, MinLength, MaxLength } from 'class-validator';

export class WalletOpBaseDto {
  /** Operator'un kendi sistemindeki player ID */
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  playerId: string;

  /** Miktar (pozitif; sign'i endpoint belirler) */
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  amount: number;

  /**
   * Idempotency key — ayni key ile ikinci istek nooperation olur,
   * orijinal transaction bulunup doner. UUID veya benzeri tek seferlik string.
   */
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  idempotencyKey: string;

  /** Oyun ID referans (varsa) — round/table referansi */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  gameRef?: string;
}

export class DebitDto extends WalletOpBaseDto {}
export class CreditDto extends WalletOpBaseDto {}

export class RollbackDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  playerId: string;

  /** Geri alinacak orijinal islemin idempotencyKey'i */
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  originalIdempotencyKey: string;

  @IsString()
  @MinLength(8)
  @MaxLength(100)
  idempotencyKey: string;
}
