import { describe, expect, it } from "vitest";
import { getMomentsForEventType } from "@/constants/data";
import { aiPicksRequestKey, buildAIPicksRequest, localSongPicks } from "@/lib/ai-picks";
import { defaultPreferences } from "@/lib/profile-state";

describe("AI picks request", () => {
  const prefs = { ...defaultPreferences, cultures: ["punjabi", "norwegian"], languages: ["punjabi"], appLanguage: "nb" as const };

  it("sends only built-in moments and catalogue candidates within the server's limits", () => {
    const request = buildAIPicksRequest(prefs, getMomentsForEventType("wedding"))!;
    expect(request.appLanguage).toBe("nb");
    expect(request.moments.length).toBeGreaterThan(0);
    expect(request.moments.length).toBeLessThanOrEqual(40);
    for (const group of request.songCandidates) expect(group.songs.length).toBeLessThanOrEqual(25);
    expect(request.cultures.map((c) => c.label)).toEqual(["Punjabi", "Norwegian"]);
  });

  it("returns null without cultures, and a stable key for identical input", () => {
    expect(buildAIPicksRequest({ ...prefs, cultures: [] }, getMomentsForEventType("wedding"))).toBeNull();
    const a = buildAIPicksRequest(prefs, getMomentsForEventType("wedding"))!;
    const b = buildAIPicksRequest(prefs, getMomentsForEventType("wedding"))!;
    expect(aiPicksRequestKey(a)).toBe(aiPicksRequestKey(b));
  });

  it("has local song picks per culture as the offline fallback", () => {
    const picks = localSongPicks(buildAIPicksRequest(prefs, getMomentsForEventType("wedding"))!);
    expect(picks.map((g) => g.cultureId)).toEqual(["punjabi", "norwegian"]);
    expect(picks[0].picks.length).toBeGreaterThan(0);
  });
});
