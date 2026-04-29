import type { LangCode } from "../i18n";

const SUPPORTED_LANGS: LangCode[] = ["tr", "en", "de", "ru"];

export function detectLangFromUrl(defaultLang: LangCode = "tr"): LangCode {
  const params = new URLSearchParams(window.location.search);
  const langParam = (params.get("lang") || "").toLowerCase() as LangCode;

  if (SUPPORTED_LANGS.includes(langParam)) {
    return langParam;
  }

  return defaultLang;
}
