import { describe, expect, it } from "vitest";
import { normalizeProfileState } from "@/lib/profile-state";
import { hasCulturalConsent, needsCulturalConsentDecision, withoutCulturalData } from "@/lib/cultural-consent";

const granted = { status: "granted", decidedAt: "2026-01-01T00:00:00Z", version: 1 };
const declined = { status: "declined", decidedAt: "2026-01-01T00:00:00Z", version: 1 };

describe("profile state normalisation", () => {
  it("keeps all nine event types and all six UI languages", () => {
    for (const eventType of ["wedding", "birthday", "corporate", "party", "mehendi", "sangeet", "nikkah", "sweet16", "graduation"]) {
      expect(normalizeProfileState({ preferences: { eventType, culturalDataConsent: granted } }).preferences.eventType).toBe(eventType);
    }
    for (const appLanguage of ["en", "nb", "hi", "pa", "ur", "ta"]) {
      expect(normalizeProfileState({ preferences: { appLanguage } }).preferences.appLanguage).toBe(appLanguage);
    }
    expect(normalizeProfileState({ preferences: { appLanguage: "xx", eventType: "rave" } }).preferences).toMatchObject({ appLanguage: "en", eventType: "wedding" });
  });

  it("strips cultural data and the AI cache when consent is declined", () => {
    const state = normalizeProfileState({
      preferences: { cultures: ["sikh"], eventType: "nikkah", culturalDataConsent: declined },
      ui: { aiSuggestionsMeta: { cultures: ["sikh"], ts: 1, picks: { key: "k", model: "m", moments: [], songs: [] } } },
    });
    expect(state.preferences.cultures).toEqual([]);
    expect(state.preferences.eventType).toBe("wedding");
    expect(state.ui.aiSuggestionsMeta).toBeNull();
  });

  it("keeps cached AI picks with consent and drops malformed entries", () => {
    const state = normalizeProfileState({
      preferences: { cultures: ["sikh"], culturalDataConsent: granted },
      ui: { aiSuggestionsMeta: { cultures: ["sikh"], ts: 5, picks: {
        key: "k", model: "claude-haiku-5-5",
        moments: [{ momentId: "baraat", score: 10, tag: "Essential", reason: "r" }, { momentId: "x", score: 3, tag: "Bogus" }],
        songs: [{ cultureId: "sikh", picks: [{ songId: "s1", momentId: null, reason: "r" }, { nope: 1 }] }],
      } } },
    });
    expect(state.ui.aiSuggestionsMeta?.picks?.moments).toHaveLength(1);
    expect(state.ui.aiSuggestionsMeta?.picks?.songs[0].picks).toEqual([{ songId: "s1", momentId: null, reason: "r" }]);
  });
});

describe("cultural consent helpers", () => {
  it("asks installs that saved cultural data before consent existed", () => {
    const legacy = normalizeProfileState({ preferences: { cultures: ["punjabi"] } }).preferences;
    expect(needsCulturalConsentDecision(legacy)).toBe(true);
    const consented = normalizeProfileState({ preferences: { cultures: ["punjabi"], culturalDataConsent: granted } }).preferences;
    expect(hasCulturalConsent(consented)).toBe(true);
    expect(needsCulturalConsentDecision(consented)).toBe(false);
  });

  it("only resets culture-specific event types on withdrawal", () => {
    expect(withoutCulturalData({ eventType: "mehendi" })).toEqual({ cultures: [], eventType: "wedding" });
    expect(withoutCulturalData({ eventType: "party" })).toEqual({ cultures: [], eventType: "party" });
  });
});
