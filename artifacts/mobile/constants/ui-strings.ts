import type { AppLang } from "@/constants/i18n";
import { UI_STRINGS_HI, UI_STRINGS_NB, UI_STRINGS_PA, UI_STRINGS_TA, UI_STRINGS_UR } from "@/constants/ui-strings.data";

// Translations for screens whose text is written inline in English (Settings, paywall, AI picks
// sheet). Wrap visible text in tr("English text"); variables use {name} placeholders:
//   tr("Signed in as {email}.", { email })
// Missing entries fall back to English, so new text never shows up blank.
const DICTIONARIES: Partial<Record<AppLang, Record<string, string>>> = {
  nb: UI_STRINGS_NB,
  hi: UI_STRINGS_HI,
  pa: UI_STRINGS_PA,
  ur: UI_STRINGS_UR,
  ta: UI_STRINGS_TA,
};

export type Tr = (english: string, vars?: Record<string, string | number>) => string;

export function makeTr(lang?: string): Tr {
  const dictionary = DICTIONARIES[(lang ?? "en") as AppLang] ?? {};
  return (english, vars) => {
    let text = dictionary[english] ?? english;
    if (vars) {
      for (const [key, value] of Object.entries(vars)) text = text.split(`{${key}}`).join(String(value));
    }
    return text;
  };
}
