import type { LangCode } from "../i18n";
import type { SessionInfo } from "../api/sessionApi";

export interface GameContext {
  lang: LangCode;
  sessionInfo: SessionInfo;
}

let currentContext: GameContext | null = null;

export function setGameContext(ctx: GameContext) {
  currentContext = ctx;
}

export function getGameContext(): GameContext {
  if (!currentContext) {
    throw new Error("GameContext is not initialized yet");
  }
  return currentContext;
}
