import { useContext, useMemo } from "react";
import { localeFor, makeTr, type Tr } from "@/constants/ui-strings";
import { AppContext } from "@/context/AppContext";

// tr() for the current app language: const tr = useTr(); <Text>{tr("Save")}</Text>
// Outside AppProvider (error screens) it falls back to English instead of throwing.
export function useTr(): Tr {
  const lang = useContext(AppContext)?.preferences.appLanguage;
  return useMemo(() => makeTr(lang), [lang]);
}

// BCP 47 locale of the app language, for toLocaleDateString / toLocaleString.
export function useAppLocale(): string {
  return localeFor(useContext(AppContext)?.preferences.appLanguage);
}
