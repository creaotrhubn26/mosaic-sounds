import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { GetAiPicksBody, GetAiPicksResponse } from "@workspace/api-zod";
import { logger } from "./logger";

// AI picks: Claude Haiku 5.5 ranks the event's moments and picks songs per culture from
// candidates the app sends (always songs from the app's own catalogue). The app shows its local
// ranking first and only upgrades to these picks when this succeeds, so every failure here is
// reported as AiPicksUnavailableError (HTTP 503) and the client keeps its local result.

export const AI_PICKS_MODEL = "claude-haiku-5-5";

export type AiPicksRequest = z.infer<typeof GetAiPicksBody>;
export type AiPicksResult = z.infer<typeof GetAiPicksResponse>;

export class AiPicksUnavailableError extends Error {}

const MAX_SONG_PICKS_PER_CULTURE = 4;
const MAX_REASON_LENGTH = 200;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;

const LANGUAGE_NAMES: Record<AiPicksRequest["appLanguage"], string> = {
  en: "English",
  nb: "Norwegian (Bokmål)",
  hi: "Hindi",
  pa: "Punjabi (Gurmukhi script)",
  ur: "Urdu",
  ta: "Tamil",
};

const SYSTEM_PROMPT = `You are an expert DJ and event planner for multicultural weddings and celebrations.

You receive an event type, the cultures the hosts selected, their preferred music languages, the event's standard moments, and for each culture a list of candidate songs from the app's catalogue.

1. Score every moment from 1 to 10 for how relevant it is for these cultures and this event type, and tag it: Essential (9-10), Recommended (7-8), Optional (4-6) or Skip (1-3). Give one short reason (at most 15 words) that names the tradition when one applies.
2. For each culture, pick up to ${MAX_SONG_PICKS_PER_CULTURE} songs from that culture's own candidate list, best first, using the exact song id. Prefer songs in the preferred languages. Suggest the moment id where the song fits best, or null if none fits. Give one short reason (at most 15 words).

Only use moment ids and song ids that appear in the input. Write every reason in the language named in "reasonLanguage".`;

// Structured output schema. Ids are plain strings (not per-request enums) so the schema stays
// identical across requests; the response is checked against the request afterwards.
const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["moments", "songs"],
  properties: {
    moments: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["momentId", "score", "tag", "reason"],
        properties: {
          momentId: { type: "string" },
          score: { type: "integer" },
          tag: { type: "string", enum: ["Essential", "Recommended", "Optional", "Skip"] },
          reason: { type: "string" },
        },
      },
    },
    songs: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["cultureId", "picks"],
        properties: {
          cultureId: { type: "string" },
          picks: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["songId", "momentId", "reason"],
              properties: {
                songId: { type: "string" },
                momentId: { anyOf: [{ type: "string" }, { type: "null" }] },
                reason: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
} as const;

type ModelOutput = {
  moments?: Array<{ momentId?: unknown; score?: unknown; tag?: unknown; reason?: unknown }>;
  songs?: Array<{ cultureId?: unknown; picks?: Array<{ songId?: unknown; momentId?: unknown; reason?: unknown }> }>;
};

let client: Anthropic | null = null;

function getClient(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) throw new AiPicksUnavailableError("ANTHROPIC_API_KEY is not set");
  // Short timeout and one retry: the app already shows local picks, so a slow answer is
  // worth less than a quick fallback. Netlify functions stop after 60 s.
  client ??= new Anthropic({ apiKey, timeout: 25_000, maxRetries: 1 });
  return client;
}

// ─── Cache ────────────────────────────────────────────────────────────────────
// Per function instance. Identical requests (same cultures, moments, candidates, language) are
// common because the candidates come from a fixed catalogue.
const cache = new Map<string, { value: AiPicksResult; expiresAt: number }>();

function cacheKey(request: AiPicksRequest): string {
  return createHash("sha256").update(JSON.stringify(request)).digest("hex");
}

function readCache(key: string): AiPicksResult | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function writeCache(key: string, value: AiPicksResult): void {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

// ─── Response checking ────────────────────────────────────────────────────────

function tagForScore(score: number): AiPicksResult["moments"][number]["tag"] {
  return score >= 9 ? "Essential" : score >= 7 ? "Recommended" : score >= 4 ? "Optional" : "Skip";
}

function cleanReason(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, MAX_REASON_LENGTH) : "";
}

// Keeps only what the request allowed: known moment ids, and song ids from the same culture's
// candidate list. Tags are derived from the score so the two can never disagree.
export function sanitizeModelOutput(request: AiPicksRequest, output: ModelOutput): Omit<AiPicksResult, "model"> {
  const momentIds = new Set(request.moments.map((m) => m.id));
  const candidatesByCulture = new Map(
    request.songCandidates.map((group) => [group.cultureId, new Set(group.songs.map((s) => s.id))]),
  );

  const seenMoments = new Set<string>();
  const moments: AiPicksResult["moments"] = [];
  for (const entry of output.moments ?? []) {
    const momentId = typeof entry.momentId === "string" ? entry.momentId : "";
    if (!momentIds.has(momentId) || seenMoments.has(momentId)) continue;
    const rawScore = typeof entry.score === "number" && Number.isFinite(entry.score) ? Math.round(entry.score) : NaN;
    if (Number.isNaN(rawScore)) continue;
    const score = Math.min(10, Math.max(1, rawScore));
    seenMoments.add(momentId);
    moments.push({ momentId, score, tag: tagForScore(score), reason: cleanReason(entry.reason) });
  }

  const songs: AiPicksResult["songs"] = [];
  for (const group of output.songs ?? []) {
    const cultureId = typeof group.cultureId === "string" ? group.cultureId : "";
    const allowed = candidatesByCulture.get(cultureId);
    if (!allowed || songs.some((g) => g.cultureId === cultureId)) continue;
    const seenSongs = new Set<string>();
    const picks: AiPicksResult["songs"][number]["picks"] = [];
    for (const pick of group.picks ?? []) {
      const songId = typeof pick.songId === "string" ? pick.songId : "";
      if (!allowed.has(songId) || seenSongs.has(songId)) continue;
      seenSongs.add(songId);
      const momentId = typeof pick.momentId === "string" && momentIds.has(pick.momentId) ? pick.momentId : null;
      picks.push({ songId, momentId, reason: cleanReason(pick.reason) });
      if (picks.length >= MAX_SONG_PICKS_PER_CULTURE) break;
    }
    if (picks.length > 0) songs.push({ cultureId, picks });
  }

  return { moments, songs };
}

// ─── Main entry ───────────────────────────────────────────────────────────────

export async function getAiPicks(request: AiPicksRequest): Promise<AiPicksResult> {
  const key = cacheKey(request);
  const cached = readCache(key);
  if (cached) return cached;

  const anthropic = getClient();
  const input = {
    reasonLanguage: LANGUAGE_NAMES[request.appLanguage],
    eventType: request.eventType,
    cultures: request.cultures,
    preferredLanguages: request.languages,
    moments: request.moments,
    songCandidates: request.songCandidates,
  };

  let response: Anthropic.Message;
  try {
    response = await anthropic.messages.create({
      model: AI_PICKS_MODEL,
      max_tokens: 4000,
      // A short scoring/selection task: no extended reasoning, low effort keeps it fast and cheap.
      thinking: { type: "disabled" },
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: OUTPUT_SCHEMA as unknown as Record<string, unknown> },
      },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: JSON.stringify(input) }],
    });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      throw new AiPicksUnavailableError("Claude API rate limit reached");
    }
    if (error instanceof Anthropic.APIError) {
      logger.warn({ status: error.status, message: error.message }, "Claude API error for AI picks");
      throw new AiPicksUnavailableError(`Claude API error${error.status ? ` ${error.status}` : ""}`);
    }
    throw new AiPicksUnavailableError(error instanceof Error ? error.message : "Claude API request failed");
  }

  if (response.stop_reason !== "end_turn") {
    // refusal (Haiku has no server-side fallback) or max_tokens: keep the local picks.
    logger.warn({ stopReason: response.stop_reason }, "AI picks did not complete");
    throw new AiPicksUnavailableError(`AI picks stopped: ${response.stop_reason}`);
  }

  const text = response.content.find((block): block is Anthropic.TextBlock => block.type === "text")?.text ?? "";
  let output: ModelOutput;
  try {
    output = JSON.parse(text) as ModelOutput;
  } catch {
    throw new AiPicksUnavailableError("AI picks returned invalid JSON");
  }

  const result: AiPicksResult = GetAiPicksResponse.parse({
    model: response.model,
    ...sanitizeModelOutput(request, output),
  });
  if (result.moments.length === 0 && result.songs.length === 0) {
    throw new AiPicksUnavailableError("AI picks returned nothing usable");
  }

  logger.info(
    { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens, moments: result.moments.length },
    "AI picks generated",
  );
  writeCache(key, result);
  return result;
}
