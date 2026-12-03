import type { Song } from "@/constants/data";
import { msg } from "@/constants/ui-strings";
import { resolveApiBaseUrl } from "@/lib/app-profile-api";
import type { PlaybackMode } from "@/lib/profile-state";

export type ResolvedSongAudioSource = {
  url: string;
  artworkUrl: string | null;
  durationMs: number | null;
  label: string;
  // Where the audio comes from. Apple's preview terms require crediting Apple Music and
  // linking to the song there whenever an iTunes preview is played.
  provider: "apple_music" | "custom";
  storeUrl: string | null;
};

export function buildAppleMusicSearchUrl(title: string, artist: string): string {
  const term = [title, artist].map((part) => part.trim()).filter(Boolean).join(" ");
  return `https://music.apple.com/search?term=${encodeURIComponent(term)}`;
}

type SongPreviewLookupPayload = {
  matchedTitle?: unknown;
  matchedArtist?: unknown;
  previewUrl?: unknown;
  artworkUrl?: unknown;
  durationMs?: unknown;
};

const previewCache = new Map<string, ResolvedSongAudioSource | null>();
const inflightRequests = new Map<string, Promise<ResolvedSongAudioSource | null>>();

function getSongCacheKey(song: Song): string {
  return song.id || `${song.title}::${song.artist}`;
}

function buildPreviewLookupUrl(song: Song): string {
  const baseUrl = resolveApiBaseUrl();
  if (!baseUrl) {
    throw new Error("API base URL is not configured");
  }

  const url = new URL("/api/song-preview", `${baseUrl}/`);
  url.searchParams.set("title", song.title);
  if (song.artist.trim().length > 0) {
    url.searchParams.set("artist", song.artist);
  }
  return url.toString();
}

export async function resolveSongAudioSource(
  song: Song,
  playbackMode: PlaybackMode = "preview_only",
): Promise<ResolvedSongAudioSource | null> {
  if (playbackMode === "youtube") {
    return null;
  }

  if (song.previewUrl?.trim()) {
    return {
      url: song.previewUrl.trim(),
      artworkUrl: song.artworkUrl?.trim() || null,
      durationMs: null,
      label: msg("Preview"),
      provider: "custom" as const,
      storeUrl: null,
    };
  }

  const cacheKey = getSongCacheKey(song);
  if (previewCache.has(cacheKey)) {
    return previewCache.get(cacheKey) ?? null;
  }

  const existingRequest = inflightRequests.get(cacheKey);
  if (existingRequest) {
    return existingRequest;
  }

  const request = (async () => {
    const response = await fetch(buildPreviewLookupUrl(song), {
      method: "GET",
      headers: {
        accept: "application/json",
      },
    });

    if (!response.ok) {
      throw new Error(`Preview lookup failed with ${response.status}`);
    }

    const payload = (await response.json()) as SongPreviewLookupPayload;
    const previewUrl =
      typeof payload.previewUrl === "string" && payload.previewUrl.trim().length > 0
        ? payload.previewUrl.trim()
        : null;

    const resolved = previewUrl
      ? {
          url: previewUrl,
          artworkUrl:
            typeof payload.artworkUrl === "string" && payload.artworkUrl.trim().length > 0
              ? payload.artworkUrl.trim()
              : null,
          durationMs:
            typeof payload.durationMs === "number" && Number.isFinite(payload.durationMs)
              ? payload.durationMs
              : null,
          label: msg("Apple Music preview"),
          provider: "apple_music" as const,
          storeUrl: buildAppleMusicSearchUrl(
            typeof payload.matchedTitle === "string" && payload.matchedTitle.trim() ? payload.matchedTitle : song.title,
            typeof payload.matchedArtist === "string" && payload.matchedArtist.trim() ? payload.matchedArtist : song.artist,
          ),
        }
      : null;

    previewCache.set(cacheKey, resolved);
    return resolved;
  })();

  inflightRequests.set(cacheKey, request);

  try {
    return await request;
  } finally {
    inflightRequests.delete(cacheKey);
  }
}
