/**
 * WebSocket event rate limiter.
 * Her (userId/socketId × event) kombinasyonu icin minimum cooldown uygular.
 * Aksiyon tabanli oyunda flood'a karsi savunma.
 *
 * Ornek: discard_tile 100ms, chat_message 500ms, open_series 300ms.
 */

const EVENT_COOLDOWN_MS: Record<string, number> = {
  // Game actions — cok hizli spam onlenir
  'draw_tile': 150,
  'discard_tile': 150,
  'pick_discard': 200,
  'revert_pick_discard': 200,
  'open_series': 500,
  'open_pairs': 500,
  'process_tile': 100,    // Batch ISLE icin 100ms yeter (client 280ms stagger yapiyor)
  'finish_hand': 500,
  'skip_open': 500,
  'swap_joker': 500,
  'undo_action': 500,

  // Social
  'chat_message': 500,

  // Lobby / stats — okumak icin hafif limit
  'list_rooms': 1000,
  'list_leagues': 1000,
  'list_rooms_by_league': 1000,
  'get_user_stats': 1000,
  'get_game_history': 1000,
};

const lastTimestamps = new Map<string, number>();

/**
 * Rate limit check. Gecerse true doner, cooldown'daysa false (caller emit etmemeli).
 * Key: `${userOrSocketId}:${event}`
 */
export function checkRateLimit(
  userOrSocketId: string,
  event: string,
): boolean {
  const cooldown = EVENT_COOLDOWN_MS[event] ?? 100;
  const key = `${userOrSocketId}:${event}`;
  const now = Date.now();
  const last = lastTimestamps.get(key) ?? 0;
  if (now - last < cooldown) {
    return false;
  }
  lastTimestamps.set(key, now);
  return true;
}

/**
 * Cleanup: 10dk'dan eski kayitlari sil (memory leak korumasi).
 * Her 5 dakikada bir cagrilmasi tavsiye edilir.
 */
export function pruneOldRateLimits() {
  const threshold = Date.now() - 10 * 60 * 1000;
  for (const [key, ts] of lastTimestamps.entries()) {
    if (ts < threshold) lastTimestamps.delete(key);
  }
}

// Oto-prune — basit timer (test ortaminda set edilmesin diye node env check yok; 5dk sorun degil)
setInterval(pruneOldRateLimits, 5 * 60 * 1000).unref?.();
