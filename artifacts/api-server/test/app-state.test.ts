import { describe, expect, it } from "vitest";
import { mergeAppStates, normalizeAppState } from "../src/lib/app-state";

const granted = (at: string) => ({ status: "granted", decidedAt: at, version: 1 });
const declined = (at: string) => ({ status: "declined", decidedAt: at, version: 1 });

describe("cultural consent in stored state", () => {
  it("strips cultural data when consent is declined", () => {
    const state = normalizeAppState({
      preferences: { cultures: ["punjabi"], eventType: "nikkah", culturalDataConsent: declined("2026-01-01T00:00:00Z") },
      ui: { aiSuggestionsMeta: { cultures: ["punjabi"], ts: 1 } },
    });
    expect(state.preferences.cultures).toEqual([]);
    expect(state.preferences.eventType).toBe("wedding");
    expect(state.ui.aiSuggestionsMeta).toBeNull();
  });

  it("keeps data from installs that predate consent (they are asked in the app)", () => {
    const state = normalizeAppState({ preferences: { cultures: ["punjabi"], eventType: "nikkah" } });
    expect(state.preferences.cultures).toEqual(["punjabi"]);
    expect(state.preferences.eventType).toBe("nikkah");
  });

  it("uses the newest decision when merging a device into an account", () => {
    const account = { preferences: { onboardingComplete: true, cultures: ["sikh"], culturalDataConsent: granted("2026-01-01T00:00:00Z") } };
    const device = { preferences: { onboardingComplete: true, cultures: [], culturalDataConsent: declined("2026-06-01T00:00:00Z") } };
    const merged = mergeAppStates(account, device);
    expect((merged.preferences.culturalDataConsent as { status: string }).status).toBe("declined");
    expect(merged.preferences.cultures).toEqual([]);
  });
});
