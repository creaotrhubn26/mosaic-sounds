import type { AppLang } from "@/constants/i18n";
import hi from "@/constants/locales/hi";
import nb from "@/constants/locales/nb";
import pa from "@/constants/locales/pa";
import ta from "@/constants/locales/ta";
import ur from "@/constants/locales/ur";

// Translations for text written inline in English. Wrap visible text in tr("English text");
// variables use {name} placeholders: tr("Signed in as {email}.", { email }).
// Each language lives in constants/locales/<lang>.ts, keyed by the English text. Missing
// entries fall back to English, so new text never shows up blank; test/ui-strings.test.ts
// fails when a key used in the code is missing from a dictionary.
// In components use the useTr() hook (hooks/useTr.ts); outside React use makeTr(lang).
export const DICTIONARIES: Record<Exclude<AppLang, "en">, Record<string, string>> = { nb, hi, pa, ur, ta };

export type Tr = (english: string, vars?: Record<string, string | number>) => string;

export function makeTr(lang?: string): Tr {
  const dictionary: Record<string, string> = DICTIONARIES[lang as Exclude<AppLang, "en">] ?? {};
  return (english, vars) => {
    let text = dictionary[english] ?? english;
    if (vars) {
      for (const [key, value] of Object.entries(vars)) text = text.split(`{${key}}`).join(String(value));
    }
    return text;
  };
}

// BCP 47 locale for dates and numbers in the app language.
export function localeFor(lang?: string): string {
  switch (lang) {
    case "nb": return "nb-NO";
    case "hi": return "hi-IN";
    case "pa": return "pa-IN";
    case "ur": return "ur-PK";
    case "ta": return "ta-IN";
    default: return "en-GB";
  }
}

// Marks English text that is translated later with tr(text), e.g. in a static array:
// const STEPS = [{ title: msg("Browse your moments") }]; … <Text>{tr(step.title)}</Text>
// It returns the text unchanged; test/ui-strings.test.ts collects msg() and tr() literals.
export const msg = (english: string): string => english;

// Song tags are ids like "dhol-drop"; their display text is the translated "dhol drop", with
// the first letter capitalised (a CSS-style capitalize would turn Norwegian "Høy energi"
// into "Høy Energi"). Unknown tags show as written.
export function tagLabel(tr: Tr, tag: string): string {
  const text = tr(tag.toLowerCase().replace(/[-_]/g, " ").trim());
  return text.charAt(0).toUpperCase() + text.slice(1);
}
