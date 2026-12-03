import { msg } from "@/constants/ui-strings";
import { resolveApiBaseUrl } from "@/lib/app-profile-api";

// Search the Spotify or Apple Music catalogue through the API (no user sign-in needed),
// used by "Add song" to import a track's title, artist, artwork and 30 s preview.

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

// Apple's catalogue is per storefront; use the device region when we know it.
function storefront(): string {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? "";
    const region = locale.split("-")[1]?.toLowerCase();
    return region && /^[a-z]{2}$/.test(region) ? region : "us";
  } catch {
    return "us";
  }
}

export async function searchMusicCatalog(provider: MusicProvider, query: string): Promise<MusicTrack[]> {
  const baseUrl = resolveApiBaseUrl();
  const q = query.trim().slice(0, 100);
  if (!baseUrl || !q) return [];
  const params = new URLSearchParams({ provider, q, country: storefront() });
  const response = await fetch(`${baseUrl}/api/music/search?${params}`, { headers: { accept: "application/json" } });
  if (response.status === 503) {
    throw new Error(provider === "spotify" ? msg("Spotify search isn't available right now.") : msg("Apple Music search is busy — try again in a moment."));
  }
  if (!response.ok) throw new Error(msg("Search failed. Check your connection and try again."));
  const data = (await response.json()) as { tracks?: MusicTrack[] };
  return Array.isArray(data.tracks) ? data.tracks : [];
}
