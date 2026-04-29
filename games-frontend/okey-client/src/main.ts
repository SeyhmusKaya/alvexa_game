// Sentry MUST be first — init edilebilmesi icin
import { captureException, setSentryUser } from "./instrument";
import Phaser from "phaser";
import SplashScene from "./game/scenes/SplashScene";
import TutorialScene from "./game/scenes/TutorialScene";
import LobbyScene from "./game/scenes/LobbyScene";
import { Okey101Scene } from "./game/scenes/Okey101Scene";
import { detectLangFromUrl } from "./config/lang";
import { t } from "./i18n";
import { initSession } from "./api/sessionApi";
import { setGameContext, getGameContext } from "./game/GameConfig";
import { getStoredProfile } from "./game/ui/LoginModal";

// Persisted profile varsa Sentry'e kullanici context'i ver
const _storedProfile = getStoredProfile();
if (_storedProfile) setSentryUser({ id: _storedProfile.id, username: _storedProfile.username });

// ---- Phaser config (FONKSİYON DIŞINDA) ----
export const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: "game-container",        // html'de <div id="game-container">
  backgroundColor: "#020617",
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH, // Optional with RESIZE, but harmless
    width: '100%',
    height: '100%',
  },
  scene: [SplashScene, TutorialScene, LobbyScene, Okey101Scene],
};
// -------------------------------------------

async function bootstrap() {
  const lang = detectLangFromUrl();
  const sessionInfo = await initSession(lang);

  setGameContext({ lang: sessionInfo.lang, sessionInfo });

  updateHeaderUI();

  // burası da gameConfig olacak
  new Phaser.Game(gameConfig);
}
function updateHeaderUI() {
  const { lang, sessionInfo } = getGameContext();

  const titleEl = document.getElementById("kmr-title");
  const subtitleEl = document.getElementById("kmr-subtitle");
  const balanceEl = document.getElementById("kmr-balance-label");
  const langEl = document.getElementById("kmr-lang-label");

  if (titleEl) titleEl.textContent = t(lang, "game.title");
  if (subtitleEl) subtitleEl.textContent = t(lang, "game.subtitle");
  if (balanceEl)
    balanceEl.textContent = `${t(lang, "ui.balance")}: ${sessionInfo.balance.toFixed(
      2
    )} ${sessionInfo.currency}`;
  if (langEl) langEl.textContent = lang.toUpperCase();
}

// Global hata yakalayicilar — Sentry'ye route edilir
window.addEventListener('error', (ev) => {
  captureException(ev.error || new Error(ev.message), { filename: ev.filename, line: ev.lineno });
});
window.addEventListener('unhandledrejection', (ev) => {
  captureException(ev.reason instanceof Error ? ev.reason : new Error(String(ev.reason)));
});

bootstrap().catch((err) => {
  console.error("KMR Okey bootstrap error:", err);
  captureException(err, { stage: 'bootstrap' });
});
