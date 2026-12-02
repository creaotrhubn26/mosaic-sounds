import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { resolveApiBaseUrl } from "@/lib/app-profile-api";

// The privacy policy and terms are served by the API server (/api/privacy, /api/terms), so
// the in-app links always point at the version deployed with the backend. app.json's
// `extra` URLs are only a fallback for builds without a configured API base URL.

function extraUrl(key: "privacyPolicyUrl" | "termsUrl"): string | null {
  const value = (Constants.expoConfig?.extra as Record<string, unknown> | undefined)?.[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export function getPrivacyPolicyUrl(): string {
  const base = resolveApiBaseUrl();
  return base ? `${base}/api/privacy` : extraUrl("privacyPolicyUrl") ?? "https://mosaicbeats.app/privacy";
}

export function getTermsUrl(): string {
  const base = resolveApiBaseUrl();
  return base ? `${base}/api/terms` : extraUrl("termsUrl") ?? "https://mosaicbeats.app/terms";
}

export function openLegalPage(url: string): void {
  void WebBrowser.openBrowserAsync(url).catch(() => undefined);
}
