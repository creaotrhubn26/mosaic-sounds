import { CULTURES, SONG_DATABASE, type Song, type WeddingMoment } from "@/constants/data";
import { msg } from "@/constants/ui-strings";
import { resolveApiBaseUrl } from "@/lib/app-profile-api";
import type { AIPicks, UserPreferences } from "@/lib/profile-state";

// "AI picks": the home screen shows its local ranking at once, then asks the server for a
// Claude Haiku ranking (POST /api/ai/picks) and swaps it in when it arrives. Every failure —
// offline, no consent, server error, timeout — keeps the local result, so the sheet always works.
// Only call this with the user's cultural consent (lib/cultural-consent.ts): the request
// contains their selected cultures.

const CANDIDATES_PER_CULTURE = 25;
const LOCAL_PICKS_PER_CULTURE = 3;
const REQUEST_TIMEOUT_MS = 30_000;
export const AI_PICKS_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

type AppLanguage = NonNullable<UserPreferences["appLanguage"]>;

export type AIPicksRequest = {
  appLanguage: AppLanguage;
  eventType: string;
  cultures: Array<{ id: string; label: string }>;
  languages: string[];
  moments: Array<{ id: string; label: string }>;
  songCandidates: Array<{ cultureId: string; songs: Array<{ id: string; title: string; artist: string }> }>;
};

export type CultureSongPicks = {
  cultureId: string;
  cultureLabel: string;
  picks: Array<{ song: Song; momentId: string | null; reason: string }>;
};

export function cultureLabel(cultureId: string): string {
  return CULTURES.find((c) => c.id === cultureId)?.label ?? cultureId.replace(/_/g, " ");
}

// Songs from the catalogue tagged with this culture, best local matches first.
function cultureCandidates(cultureId: string, preferences: UserPreferences): Song[] {
  const energyTarget = (preferences.energy ?? 0.7) * 100;
  const traditional = (preferences.vibe ?? 0.5) < 0.5;
  const languages = preferences.languages ?? [];
  return SONG_DATABASE
    .filter((song) => song.cultureTags.includes(cultureId))
    .filter((song) => !(preferences.cleanLyrics ?? true) || song.familyFriendly)
    .map((song) => {
      const languageMatch = languages.length === 0 || languages.some((l) => song.languageTags.includes(l)) ? 30 : 0;
      const energyMatch = Math.max(0, 40 - Math.abs(song.energyScore - energyTarget) * 0.4);
      const vibeMatch = traditional ? song.dholScore * 0.3 : song.danceability * 0.3;
      return { song, score: languageMatch + energyMatch + vibeMatch };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, CANDIDATES_PER_CULTURE)
    .map((entry) => entry.song);
}

// The request is built from built-in moments only: custom moments are the user's own text and
// stay local. Returns null when there is nothing for the AI to work on.
export function buildAIPicksRequest(
  preferences: UserPreferences,
  builtInMoments: WeddingMoment[],
): AIPicksRequest | null {
  const cultures = (preferences.cultures ?? []).slice(0, 8);
  if (cultures.length === 0 || builtInMoments.length === 0) return null;
  return {
    appLanguage: preferences.appLanguage ?? "en",
    eventType: preferences.eventType ?? "wedding",
    cultures: cultures.map((id) => ({ id, label: cultureLabel(id) })),
    languages: (preferences.languages ?? []).slice(0, 10),
    moments: builtInMoments.slice(0, 40).map((m) => ({ id: m.id, label: m.label.slice(0, 80) })),
    songCandidates: cultures
      .map((cultureId) => ({
        cultureId,
        songs: cultureCandidates(cultureId, preferences).map((s) => ({
          id: s.id,
          title: s.title.slice(0, 120),
          artist: s.artist.slice(0, 120),
        })),
      }))
      .filter((group) => group.songs.length > 0),
  };
}

// Stable key for caching a result: same input, same answer.
export function aiPicksRequestKey(request: AIPicksRequest): string {
  const text = JSON.stringify(request);
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${hash.toString(36)}-${text.length}`;
}

// Offline song picks: the top local candidates per culture.
export function localSongPicks(request: AIPicksRequest): CultureSongPicks[] {
  const songsById = new Map(SONG_DATABASE.map((s) => [s.id, s]));
  return request.songCandidates.map((group) => {
    const label = cultureLabel(group.cultureId);
    return {
      cultureId: group.cultureId,
      cultureLabel: label,
      picks: group.songs
        .slice(0, LOCAL_PICKS_PER_CULTURE)
        .map((s) => songsById.get(s.id))
        .filter((s): s is Song => Boolean(s))
        // Template filled and translated where it is shown.
        .map((song) => ({ song, momentId: song.moments[0] ?? null, reason: msg("Top {culture} match for your style") })),
    };
  });
}

export function songPicksFromAI(picks: AIPicks): CultureSongPicks[] {
  const songsById = new Map(SONG_DATABASE.map((s) => [s.id, s]));
  return picks.songs.map((group) => ({
    cultureId: group.cultureId,
    cultureLabel: cultureLabel(group.cultureId),
    picks: group.picks
      .map((p) => ({ song: songsById.get(p.songId), momentId: p.momentId, reason: p.reason }))
      .filter((p): p is { song: Song; momentId: string | null; reason: string } => Boolean(p.song)),
  }));
}

// Returns null on any failure; the caller keeps its local picks.
export async function fetchAIPicks(request: AIPicksRequest): Promise<AIPicks | null> {
  const baseUrl = resolveApiBaseUrl();
  if (!baseUrl) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}/api/ai/picks`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as Partial<AIPicks>;
    if (typeof data.model !== "string" || !Array.isArray(data.moments) || !Array.isArray(data.songs)) return null;
    return { key: aiPicksRequestKey(request), model: data.model, moments: data.moments, songs: data.songs };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
