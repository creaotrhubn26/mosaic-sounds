import type { EventType } from "@/constants/data";
import type { CulturalDataConsent, UserPreferences } from "@/lib/profile-state";

// Explicit consent (GDPR art. 9(2)(a)) for choices that can reveal religious beliefs or
// ethnic origin: selected cultures and culture/religion-specific event types.
//
// Bump CULTURAL_CONSENT_VERSION when the consent text changes materially — everyone who
// consented to an older version is asked again.
export const CULTURAL_CONSENT_VERSION = 1;

// Event types that are themselves tied to a religious or ethnic tradition. Keep in sync with
// SENSITIVE_EVENT_TYPES in artifacts/api-server/src/lib/app-state.ts.
export const SENSITIVE_EVENT_TYPES: readonly EventType[] = ["mehendi", "sangeet", "nikkah"];

export function isSensitiveEventType(eventType: EventType | undefined): boolean {
  return eventType !== undefined && SENSITIVE_EVENT_TYPES.includes(eventType);
}

export function hasCulturalConsent(preferences: Pick<UserPreferences, "culturalDataConsent">): boolean {
  const consent = preferences.culturalDataConsent;
  return consent?.status === "granted" && consent.version >= CULTURAL_CONSENT_VERSION;
}

export function holdsCulturalData(preferences: Pick<UserPreferences, "cultures" | "eventType">): boolean {
  return preferences.cultures.length > 0 || isSensitiveEventType(preferences.eventType);
}

// True for installs that saved cultural data before consent existed (or before the current
// consent version): they must be asked before that data is used any further.
export function needsCulturalConsentDecision(preferences: UserPreferences): boolean {
  return holdsCulturalData(preferences) && !hasCulturalConsent(preferences);
}

export function buildConsentRecord(granted: boolean): CulturalDataConsent {
  return {
    status: granted ? "granted" : "declined",
    decidedAt: new Date().toISOString(),
    version: CULTURAL_CONSENT_VERSION,
  };
}

// Preference changes that remove all cultural data, used when consent is declined or withdrawn.
export function withoutCulturalData(
  preferences: Pick<UserPreferences, "eventType">,
): Pick<UserPreferences, "cultures" | "eventType"> {
  return {
    cultures: [],
    eventType: isSensitiveEventType(preferences.eventType) ? "wedding" : preferences.eventType,
  };
}
