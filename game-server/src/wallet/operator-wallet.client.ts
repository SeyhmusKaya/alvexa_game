import { Injectable, Logger } from '@nestjs/common';
import type { Operator } from '../game/entity/operator.entity';
import { MetricsService } from '../metrics/metrics.service';

/**
 * Operator'un kendi wallet webhook'una HTTP proxy.
 *
 * True seamless mode: operator chip ledger'i kendi sisteminde tutar, biz sadece
 * debit/credit emri gondeririz, operator sonuctaki yeni bakiyeyi doner.
 *
 * Fallback: operator.walletEndpoint null ise → internal wallet (bizim user.chips)
 */

export interface OpWalletPayload {
  op: 'debit' | 'credit' | 'rollback';
  playerId: string;
  amount: number;
  idempotencyKey: string;
  gameRef?: string;
  originalIdempotencyKey?: string; // rollback icin
  currency?: string;
}

export interface OpWalletResponse {
  ok: boolean;
  balance: number;
  currency: string;
  transactionId?: string;
}

@Injectable()
export class OperatorWalletClient {
  private readonly logger = new Logger(OperatorWalletClient.name);
  private readonly DEFAULT_TIMEOUT_MS = 5_000;
  private readonly MAX_RETRIES = 2;

  constructor(private readonly metrics: MetricsService) {}

  /**
   * Operator'un webhook'una POST — retry + timeout ile.
   * Basarili: operator response'u doner.
   * Fail: hata firlatir (caller karar verir: reject mi fallback mi).
   */
  async call(operator: Operator, payload: OpWalletPayload): Promise<OpWalletResponse> {
    if (!operator.walletEndpoint) {
      throw new Error('Operator walletEndpoint tanimli degil — internal mode kullan');
    }

    let lastErr: any;
    for (let attempt = 0; attempt <= this.MAX_RETRIES; attempt++) {
      try {
        const res = await this.doFetch(operator.walletEndpoint, payload, operator.id);
        this.metrics.walletOps.inc({ type: `proxy_${payload.op}` });
        return res;
      } catch (err: any) {
        lastErr = err;
        const remaining = this.MAX_RETRIES - attempt;
        this.logger.warn(
          `[OpWallet] ${operator.slug} attempt ${attempt + 1}/${this.MAX_RETRIES + 1} failed: ${err.message} (retries left: ${remaining})`,
        );
        // 4xx → retry etme (idempotency/validation hatasi); 5xx/network → retry
        if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
          break;
        }
        if (attempt < this.MAX_RETRIES) {
          await this.sleep(100 * Math.pow(2, attempt)); // exponential backoff 100/200/400ms
        }
      }
    }

    this.metrics.walletOps.inc({ type: `proxy_fail` });
    throw lastErr || new Error('Operator wallet unreachable');
  }

  private async doFetch(
    url: string,
    payload: OpWalletPayload,
    operatorId: string,
  ): Promise<OpWalletResponse> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), this.DEFAULT_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Alvexa-Operator-Id': operatorId,
          'X-Idempotency-Key': payload.idempotencyKey,
        },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err: any = new Error(`Operator wallet HTTP ${res.status}`);
        err.statusCode = res.status;
        err.body = body;
        throw err;
      }
      if (typeof body.balance !== 'number') {
        throw new Error('Operator response.balance missing/invalid');
      }
      return {
        ok: !!body.ok || true,
        balance: body.balance,
        currency: body.currency || 'TL',
        transactionId: body.transactionId,
      };
    } finally {
      clearTimeout(t);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
