import { OperatorWalletClient } from './operator-wallet.client';

/**
 * Operator wallet HTTP proxy client — retry/timeout/backoff dogrulamasi.
 * fetch global mock ile izole edilir.
 */

const mockOperator: any = {
  id: 'op-uuid-1',
  slug: 'casino-x',
  walletEndpoint: 'https://casino-x.com/api/wallet',
};

const mockMetrics = {
  walletOps: { inc: jest.fn() },
};

const basePayload = {
  op: 'debit' as const,
  playerId: 'p1',
  amount: 100,
  idempotencyKey: 'idemp-1',
};

describe('OperatorWalletClient', () => {
  let client: OperatorWalletClient;
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    client = new OperatorWalletClient(mockMetrics as any);
    fetchSpy = jest.spyOn(global, 'fetch');
    mockMetrics.walletOps.inc.mockClear();
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('basarili 200 → response parse edilir + metric artar', async () => {
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, balance: 500, currency: 'TL', transactionId: 'tx-xyz' }),
    } as any);

    const res = await client.call(mockOperator, basePayload);
    expect(res.balance).toBe(500);
    expect(res.currency).toBe('TL');
    expect(res.transactionId).toBe('tx-xyz');
    expect(mockMetrics.walletOps.inc).toHaveBeenCalledWith({ type: 'proxy_debit' });
  });

  it('walletEndpoint null → hata firlatir', async () => {
    const op = { ...mockOperator, walletEndpoint: null };
    await expect(client.call(op, basePayload)).rejects.toThrow('walletEndpoint tanimli degil');
  });

  it('4xx response → retry ETMEZ (tek deneme)', async () => {
    fetchSpy.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: 'invalid_request' }),
    } as any);

    await expect(client.call(mockOperator, basePayload)).rejects.toThrow('HTTP 400');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(mockMetrics.walletOps.inc).toHaveBeenCalledWith({ type: 'proxy_fail' });
  });

  it('5xx response → 3 kez dener (retry exhausted)', async () => {
    fetchSpy.mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ error: 'temporary' }),
    } as any);

    await expect(client.call(mockOperator, basePayload)).rejects.toThrow('HTTP 503');
    expect(fetchSpy).toHaveBeenCalledTimes(3); // ilk + 2 retry
  });

  it('ilk deneme network fail, ikinci basarili → success', async () => {
    fetchSpy
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, balance: 250, currency: 'TL' }),
      } as any);

    const res = await client.call(mockOperator, basePayload);
    expect(res.balance).toBe(250);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(mockMetrics.walletOps.inc).toHaveBeenCalledWith({ type: 'proxy_debit' });
  });

  it('response.balance eksik → hata', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, currency: 'TL' }),
    } as any);

    await expect(client.call(mockOperator, basePayload)).rejects.toThrow('balance missing');
  });

  it('idempotency + operator id header gonderilir', async () => {
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, balance: 100, currency: 'TL' }),
    } as any);

    await client.call(mockOperator, basePayload);
    const call = fetchSpy.mock.calls[0];
    const opts = call[1] as any;
    expect(opts.method).toBe('POST');
    expect(opts.headers['X-Alvexa-Operator-Id']).toBe('op-uuid-1');
    expect(opts.headers['X-Idempotency-Key']).toBe('idemp-1');
    expect(opts.headers['Content-Type']).toBe('application/json');
    const body = JSON.parse(opts.body);
    expect(body.playerId).toBe('p1');
    expect(body.amount).toBe(100);
  });
});
