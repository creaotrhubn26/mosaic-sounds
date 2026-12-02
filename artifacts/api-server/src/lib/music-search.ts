import { searchSpotifyCatalog } from "./spotify";

// Catalogue search for importing songs in the app ("Add song" → Spotify / Apple Music).
// Spotify uses the app's own token; Apple Music uses Apple's public iTunes Search API, which
// covers the Apple Music catalogue and returns the song's Apple Music link and 30 s preview.

export type MusicProvider = "spotify" | "apple_music";

export type MusicTrack = {
  provider: MusicProvider;
  id: string;
  title: string;
  artist: string;
  album: string | null;
  artworkUrl: string | null;
  previewUrl: string | null;
  url: string;
  durationMs: number | null;
};

export class MusicSearchError extends Error {
  constructor(message: string, readonly statusCode = 502) {
    super(message);
  }
}

type ItunesTrack = {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackViewUrl?: string;
  trackTimeMillis?: number;
};

export async function searchAppleMusicCatalog(query: string, country: string, limit = 10): Promise<MusicTrack[]> {
  const params = new URLSearchParams({ term: query, entity: "song", limit: String(limit), country });
  const response = await fetch(`https://itunes.apple.com/search?${params}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 403 || response.status === 429) throw new MusicSearchError("Apple Music search is busy, try again", 503);
  if (!response.ok) throw new MusicSearchError(`Apple Music search failed (${response.status})`);
  const data = (await response.json()) as { results?: ItunesTrack[] };
  return (data.results ?? [])
    .filter((r) => r.trackId && r.trackName && r.artistName)
    .map((r) => ({
      provider: "apple_music" as const,
      id: String(r.trackId),
      title: r.trackName!,
      artist: r.artistName!,
      album: r.collectionName ?? null,
      artworkUrl: r.artworkUrl100 ? r.artworkUrl100.replace(/\/(\d+)x\1bb\./, "/600x600bb.") : null,
      previewUrl: r.previewUrl ?? null,
      url: r.trackViewUrl ?? `https://music.apple.com/search?term=${encodeURIComponent(`${r.trackName} ${r.artistName}`)}`,
      durationMs: r.trackTimeMillis ?? null,
    }));
}

export async function searchMusic(provider: MusicProvider, query: string, country: string): Promise<MusicTrack[]> {
  return provider === "spotify" ? searchSpotifyCatalog(query, 10) : searchAppleMusicCatalog(query, country, 10);
}
