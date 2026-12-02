import { describe, expect, it } from "vitest";
import { sanitizeModelOutput, type AiPicksRequest } from "../src/lib/ai-picks";

const request: AiPicksRequest = {
  appLanguage: "en",
  eventType: "wedding",
  cultures: [{ id: "punjabi", label: "Punjabi" }],
  languages: [],
  moments: [{ id: "baraat", label: "Baraat" }, { id: "first_dance", label: "First dance" }],
  songCandidates: [{ cultureId: "punjabi", songs: [{ id: "s1", title: "A", artist: "X" }, { id: "s2", title: "B", artist: "Y" }] }],
};

describe("sanitizeModelOutput", () => {
  it("keeps only ids from the request and derives tags from clamped scores", () => {
    const result = sanitizeModelOutput(request, {
      moments: [
        { momentId: "baraat", score: 10, tag: "Skip", reason: "Central" },
        { momentId: "made_up", score: 9, tag: "Essential", reason: "x" },
        { momentId: "first_dance", score: 42, tag: "Optional", reason: "y" },
        { momentId: "baraat", score: 1, tag: "Skip", reason: "duplicate" },
      ],
      songs: [
        { cultureId: "punjabi", picks: [
          { songId: "s1", momentId: "baraat", reason: "r" },
          { songId: "s999", momentId: null, reason: "hallucinated" },
          { songId: "s2", momentId: "nope", reason: "r2" },
          { songId: "s1", momentId: null, reason: "duplicate" },
        ] },
        { cultureId: "klingon", picks: [{ songId: "s1", momentId: null, reason: "x" }] },
      ],
    });
    expect(result.moments).toEqual([
      { momentId: "baraat", score: 10, tag: "Essential", reason: "Central" },
      { momentId: "first_dance", score: 10, tag: "Essential", reason: "y" },
    ]);
    expect(result.songs).toEqual([
      { cultureId: "punjabi", picks: [
        { songId: "s1", momentId: "baraat", reason: "r" },
        { songId: "s2", momentId: null, reason: "r2" },
      ] },
    ]);
  });

  it("copes with missing or malformed output", () => {
    expect(sanitizeModelOutput(request, {})).toEqual({ moments: [], songs: [] });
    expect(sanitizeModelOutput(request, { moments: [{ momentId: "baraat", score: "high" }] }).moments).toEqual([]);
  });
});
