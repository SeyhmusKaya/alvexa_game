import type { LangCode } from "../i18n";

export interface SessionInfo {
  sessionToken: string;
  playerId: string;
  playerNickname: string;
  currency: string;
  balance: number;
  lang: LangCode;
}

// Şimdilik backend yok, local dev için fake session
export async function initSession(lang: LangCode): Promise<SessionInfo> {
  const params = new URLSearchParams(window.location.search);
  const sessionToken = params.get("session");

  if (!sessionToken) {
    try {
      const res = await fetch("http://localhost:3000/me");
      if (res.ok) {
        const u = await res.json();
        return {
          sessionToken: "DEV_SESSION_TOKEN",
          playerId: u.id ? u.id.toString() : "DEV_PLAYER_1",
          playerNickname: u.username || "Dev Oyuncu",
          currency: u.currency || "ML",
          balance: u.chips !== undefined ? u.chips : 1000.0,
          lang,
        };
      }
    } catch (err) {
      console.warn("Backend /me fetch failed, using fallback:", err);
    }
    
    return {
      sessionToken: "DEV_SESSION_TOKEN",
      playerId: "DEV_PLAYER_1",
      playerNickname: "Dev Oyuncu",
      currency: "TRY",
      balance: 1000.0,
      lang,
    };
  }

  // ileride burada gerçek API isteği olacak
  return {
    sessionToken,
    playerId: "REMOTE_PLAYER_1",
    playerNickname: "Remote Oyuncu",
    currency: "TRY",
    balance: 500.0,
    lang,
  };
}
