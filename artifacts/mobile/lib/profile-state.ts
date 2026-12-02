import type { EventType, Song } from "@/constants/data";
import { SENSITIVE_EVENT_TYPES } from "@/lib/cultural-consent";

export type { EventType };

export const APP_STATE_VERSION = 1;

export const LEGACY_STORAGE_KEYS = {
  version: "@mosaicbeats_schema_version",
  preferences: "@mosaicbeats_prefs",
  sets: "@mosaicbeats_sets",
  likes: "@mosaicbeats_likes",
  played: "@mosaicbeats_played",
  customMoments: "@mosaicbeats_custom_moments",
  momentData: "@mosaicbeats_moment_data",
  folders: "@mosaicbeats_folders",
  customSongs: "@mosaicbeats_custom_songs",
  onboardingStep: "@mosaicbeats_onboarding_step",
  searchHistory: "@mosaicbeats_search_history",
  aiSuggestions: "@mosaicbeats_ai_suggestions",
  clientId: "@mosaicbeats_client_id",
  authToken: "@mosaicbeats_auth_token",
  accountEmail: "@mosaicbeats_account_email",
  accountId: "@mosaicbeats_account_id",
} as const;

export type AvoidEntry = { songId: string; note: string; addedAt: string };
export type RequestEntry = { songId: string; note: string; addedAt: string };
export type PlaybackMode = "preview_only" | "youtube";

// Record of the user's decision on processing cultural/religious choices (GDPR art. 9).
export type CulturalDataConsent = {
  status: "granted" | "declined";
  decidedAt: string; // ISO timestamp
  version: number; // CULTURAL_CONSENT_VERSION the user answered
};

type AppLanguage = NonNullable<UserPreferences["appLanguage"]>;
const APP_LANGUAGES: readonly AppLanguage[] = ["en", "nb", "hi", "pa", "ur", "ta"];

const ALL_EVENT_TYPES: readonly EventType[] = [
  "wedding", "birthday", "corporate", "party", "mehendi", "sangeet", "nikkah", "sweet16", "graduation",
];

export type UserPreferences = {
  cultures: string[];
  languages: string[];
  vibe: number;
  energy: number;
  cleanLyrics: boolean;
  onboardingComplete: boolean;
  eventType?: EventType;
  weddingDate?: string;
  coupleNames?: string;
  themeMode?: "dark" | "light";
  accentColor?: string;
  hapticLevel?: "none" | "light" | "full";
  collapseUnplanned?: boolean;
  playbackMode?: PlaybackMode;
  appLanguage?: "en" | "nb" | "hi" | "pa" | "ur" | "ta";
  languageMix?: Record<string, number>;
  avoidList?: AvoidEntry[];
  requestLog?: RequestEntry[];
  culturalDataConsent?: CulturalDataConsent;
};

export type WeddingSet = {
  id: string;
  name: string;
  moment: string;
  songs: Song[];
  songNotes: Record<string, string>;
  color?: string;
  createdAt: string;
  updatedAt: string;
};

export type CustomMoment = {
  id: string;
  label: string;
  subtitle: string;
  description: string;
  emoji: string;
  createdAt: string;
};

export type MomentData = {
  notes: string;
  completed: boolean;
  durationMin?: number;
};

export type FavoriteFolder = {
  id: string;
  name: string;
  emoji: string;
  songIds: string[];
  createdAt: string;
};

export type AIMomentPick = {
  momentId: string;
  score: number;
  tag: "Essential" | "Recommended" | "Optional" | "Skip";
  reason: string;
};

export type AISongPick = { songId: string; momentId: string | null; reason: string };

// Last Claude result for the "AI picks" sheet. `key` identifies the request it answered
// (cultures, languages, moments, candidates, app language) so it is reused only for the same input.
export type AIPicks = {
  key: string;
  model: string;
  moments: AIMomentPick[];
  songs: Array<{ cultureId: string; picks: AISongPick[] }>;
};

export type AISuggestionsMeta = {
  cultures: string[];
  ts: number;
  picks?: AIPicks | null;
};

export type AppUiState = {
  onboardingDraftStep: number | null;
  searchHistory: string[];
  aiSuggestionsMeta: AISuggestionsMeta | null;
};

export type AppProfileState = {
  schemaVersion: number;
  preferences: UserPreferences;
  sets: WeddingSet[];
  likedSongIds: string[];
  alreadyPlayedSongIds: string[];
  customMoments: CustomMoment[];
  momentData: Record<string, MomentData>;
  favoriteFolders: FavoriteFolder[];
  customSongs: Song[];
  ui: AppUiState;
};

export const defaultPreferences: UserPreferences = {
  cultures: [],
  languages: [],
  vibe: 0.5,
  energy: 0.7,
  cleanLyrics: true,
  onboardingComplete: false,
  eventType: "wedding",
  themeMode: "dark",
  hapticLevel: "full",
  collapseUnplanned: false,
  playbackMode: "preview_only",
  avoidList: [],
  requestLog: [],
};

export const defaultUiState: AppUiState = {
  onboardingDraftStep: null,
  searchHistory: [],
  aiSuggestionsMeta: null,
};

export const defaultProfileState: AppProfileState = {
  schemaVersion: APP_STATE_VERSION,
  preferences: defaultPreferences,
  sets: [],
  likedSongIds: [],
  alreadyPlayedSongIds: [],
  customMoments: [],
  momentData: {},
  favoriteFolders: [],
  customSongs: [],
  ui: defaultUiState,
};

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function asNumberOr<T extends number | null>(value: unknown, fallback: T): number | T {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asObject<T extends object>(value: unknown, fallback: T): T {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as T) : fallback;
}

function asSongArray(value: unknown): Song[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Song => Boolean(item && typeof item === "object"));
}

function asSetArray(value: unknown): WeddingSet[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Partial<WeddingSet> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      id: typeof item.id === "string" ? item.id : `set_${Date.now()}`,
      name: typeof item.name === "string" ? item.name : "Untitled Set",
      moment: typeof item.moment === "string" ? item.moment : "custom",
      songs: asSongArray(item.songs),
      songNotes: asObject<Record<string, string>>(item.songNotes, {}),
      color: typeof item.color === "string" ? item.color : undefined,
      createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
      updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : new Date().toISOString(),
    }));
}

function asCustomMomentArray(value: unknown): CustomMoment[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Partial<CustomMoment> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      id: typeof item.id === "string" ? item.id : `custom_${Date.now()}`,
      label: typeof item.label === "string" ? item.label : "Custom Moment",
      subtitle: typeof item.subtitle === "string" ? item.subtitle : "Custom Moment",
      description:
        typeof item.description === "string" ? item.description : item.label ?? "Custom Moment",
      emoji: typeof item.emoji === "string" ? item.emoji : "🎵",
      createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
    }));
}

function asMomentDataRecord(value: unknown): Record<string, MomentData> {
  const input = asObject<Record<string, unknown>>(value, {});
  return Object.fromEntries(
    Object.entries(input).map(([key, raw]) => {
      const item = asObject<Record<string, unknown>>(raw, {});
      return [
        key,
        {
          notes: typeof item.notes === "string" ? item.notes : "",
          completed: item.completed === true,
          durationMin:
            typeof item.durationMin === "number" && Number.isFinite(item.durationMin)
              ? item.durationMin
              : undefined,
        },
      ];
    }),
  );
}

function asFavoriteFolderArray(value: unknown): FavoriteFolder[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Partial<FavoriteFolder> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      id: typeof item.id === "string" ? item.id : `folder_${Date.now()}`,
      name: typeof item.name === "string" ? item.name : "Folder",
      emoji: typeof item.emoji === "string" ? item.emoji : "⭐",
      songIds: asStringArray(item.songIds),
      createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
    }));
}

function asAvoidEntryArray(value: unknown): AvoidEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Partial<AvoidEntry> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      songId: typeof item.songId === "string" ? item.songId : "",
      note: typeof item.note === "string" ? item.note : "",
      addedAt: typeof item.addedAt === "string" ? item.addedAt : new Date().toISOString(),
    }))
    .filter((item) => item.songId.length > 0);
}

function asRequestEntryArray(value: unknown): RequestEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Partial<RequestEntry> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      songId: typeof item.songId === "string" ? item.songId : "",
      note: typeof item.note === "string" ? item.note : "",
      addedAt: typeof item.addedAt === "string" ? item.addedAt : new Date().toISOString(),
    }))
    .filter((item) => item.songId.length > 0);
}

function normalizeCulturalDataConsent(value: unknown): CulturalDataConsent | undefined {
  const input = asObject<Record<string, unknown>>(value, {});
  if (input.status !== "granted" && input.status !== "declined") return undefined;
  return {
    status: input.status,
    decidedAt: typeof input.decidedAt === "string" ? input.decidedAt : new Date(0).toISOString(),
    version: asNumberOr(input.version, 1),
  };
}

function normalizePreferences(value: unknown): UserPreferences {
  const input = asObject<Record<string, unknown>>(value, {});
  const culturalDataConsent = normalizeCulturalDataConsent(input.culturalDataConsent);
  const normalized = normalizePreferenceFields(input);
  normalized.culturalDataConsent = culturalDataConsent;
  // A declined (or withdrawn) consent means no cultural data may be kept, whatever an older
  // device or a merge sent us.
  if (culturalDataConsent?.status === "declined") {
    normalized.cultures = [];
    if (normalized.eventType && SENSITIVE_EVENT_TYPES.includes(normalized.eventType)) {
      normalized.eventType = "wedding";
    }
  }
  return normalized;
}

function normalizePreferenceFields(input: Record<string, unknown>): UserPreferences {
  return {
    cultures: asStringArray(input.cultures),
    languages: asStringArray(input.languages),
    vibe: asNumberOr(input.vibe, defaultPreferences.vibe),
    energy: asNumberOr(input.energy, defaultPreferences.energy),
    cleanLyrics:
      typeof input.cleanLyrics === "boolean"
        ? input.cleanLyrics
        : defaultPreferences.cleanLyrics,
    onboardingComplete:
      typeof input.onboardingComplete === "boolean"
        ? input.onboardingComplete
        : defaultPreferences.onboardingComplete,
    eventType: ALL_EVENT_TYPES.includes(input.eventType as EventType)
      ? (input.eventType as EventType)
      : "wedding",
    weddingDate: typeof input.weddingDate === "string" ? input.weddingDate : undefined,
    coupleNames: typeof input.coupleNames === "string" ? input.coupleNames : undefined,
    themeMode:
      input.themeMode === "light" || input.themeMode === "dark"
        ? input.themeMode
        : defaultPreferences.themeMode,
    accentColor: typeof input.accentColor === "string" ? input.accentColor : undefined,
    hapticLevel:
      input.hapticLevel === "none" || input.hapticLevel === "light" || input.hapticLevel === "full"
        ? input.hapticLevel
        : defaultPreferences.hapticLevel,
    collapseUnplanned:
      typeof input.collapseUnplanned === "boolean"
        ? input.collapseUnplanned
        : defaultPreferences.collapseUnplanned,
    playbackMode:
      input.playbackMode === "preview_only" || input.playbackMode === "youtube"
        ? input.playbackMode
        : input.playbackMode === "full_when_available"
          ? ("preview_only" as const) // legacy value migrated
          : defaultPreferences.playbackMode,
    languageMix: asObject<Record<string, number>>(input.languageMix, {}),
    appLanguage: APP_LANGUAGES.includes(input.appLanguage as AppLanguage)
      ? (input.appLanguage as AppLanguage)
      : "en",
    avoidList: asAvoidEntryArray(input.avoidList),
    requestLog: asRequestEntryArray(input.requestLog),
  };
}

const AI_TAGS: readonly AIMomentPick["tag"][] = ["Essential", "Recommended", "Optional", "Skip"];

function normalizeAIPicks(value: unknown): AIPicks | null {
  const input = asObject<Record<string, unknown>>(value, {});
  if (typeof input.key !== "string" || typeof input.model !== "string") return null;
  const moments = (Array.isArray(input.moments) ? input.moments : [])
    .map((m) => asObject<Record<string, unknown>>(m, {}))
    .filter((m) => typeof m.momentId === "string" && typeof m.score === "number" && AI_TAGS.includes(m.tag as AIMomentPick["tag"]))
    .map((m) => ({
      momentId: m.momentId as string,
      score: m.score as number,
      tag: m.tag as AIMomentPick["tag"],
      reason: typeof m.reason === "string" ? m.reason : "",
    }));
  const songs = (Array.isArray(input.songs) ? input.songs : [])
    .map((g) => asObject<Record<string, unknown>>(g, {}))
    .filter((g) => typeof g.cultureId === "string")
    .map((g) => ({
      cultureId: g.cultureId as string,
      picks: (Array.isArray(g.picks) ? g.picks : [])
        .map((p) => asObject<Record<string, unknown>>(p, {}))
        .filter((p) => typeof p.songId === "string")
        .map((p) => ({
          songId: p.songId as string,
          momentId: typeof p.momentId === "string" ? p.momentId : null,
          reason: typeof p.reason === "string" ? p.reason : "",
        })),
    }));
  return { key: input.key, model: input.model, moments, songs };
}

function normalizeUiState(value: unknown): AppUiState {
  const input = asObject<Record<string, unknown>>(value, {});
  const aiMeta = asObject<Record<string, unknown>>(input.aiSuggestionsMeta, {});

  return {
    onboardingDraftStep:
      typeof input.onboardingDraftStep === "number" && input.onboardingDraftStep >= 0
        ? input.onboardingDraftStep
        : null,
    searchHistory: asStringArray(input.searchHistory),
    aiSuggestionsMeta:
      typeof aiMeta.ts === "number"
        ? {
            cultures: asStringArray(aiMeta.cultures),
            ts: aiMeta.ts,
            picks: normalizeAIPicks(aiMeta.picks),
          }
        : null,
  };
}

export function normalizeProfileState(value: unknown): AppProfileState {
  const input = asObject<Record<string, unknown>>(value, {});

  const preferences = normalizePreferences(input.preferences);
  const ui = normalizeUiState(input.ui);
  if (preferences.culturalDataConsent?.status === "declined") {
    // The AI suggestion cache records the cultures it was computed for.
    ui.aiSuggestionsMeta = null;
  }

  return {
    schemaVersion: asNumberOr(input.schemaVersion, APP_STATE_VERSION),
    preferences,
    sets: asSetArray(input.sets),
    likedSongIds: asStringArray(input.likedSongIds),
    alreadyPlayedSongIds: asStringArray(input.alreadyPlayedSongIds),
    customMoments: asCustomMomentArray(input.customMoments),
    momentData: asMomentDataRecord(input.momentData),
    favoriteFolders: asFavoriteFolderArray(input.favoriteFolders),
    customSongs: asSongArray(input.customSongs),
    ui,
  };
}

export function isProfileStateMeaningful(state: AppProfileState): boolean {
  return Boolean(
    state.preferences.onboardingComplete ||
      state.preferences.cultures.length > 0 ||
      state.preferences.languages.length > 0 ||
      state.preferences.coupleNames ||
      state.preferences.weddingDate ||
      state.preferences.avoidList?.length ||
      state.preferences.requestLog?.length ||
      state.sets.length > 0 ||
      state.likedSongIds.length > 0 ||
      state.alreadyPlayedSongIds.length > 0 ||
      state.customMoments.length > 0 ||
      Object.keys(state.momentData).length > 0 ||
      state.favoriteFolders.length > 0 ||
      state.customSongs.length > 0 ||
      state.ui.searchHistory.length > 0 ||
      state.ui.onboardingDraftStep !== null ||
      state.ui.aiSuggestionsMeta,
  );
}
