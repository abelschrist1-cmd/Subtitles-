export type AnimeFormat = "TV" | "TV_SHORT" | "MOVIE" | "OVA" | "ONA" | "SPECIAL" | "UNKNOWN";
export type AnimeEpisodeKind = "episode" | "special" | "ova" | "movie" | "unknown";

export interface AnimeIdentity {
  canonicalTitle: string;
  aliases: string[];
  anilistId?: number;
  malId?: number;
  tmdbId?: number;
  format?: AnimeFormat;
  episodeCount?: number;
  seasonYear?: number;
}

export interface EpisodeNumberMapping {
  /** Absolute episode number used by release groups. */
  absolute: number;
  /** Season number as presented by the user's catalogue. */
  season: number;
  /** Episode number within that season. */
  episode: number;
}

export interface AnimeEpisodeRequest {
  title: string;
  filename?: string;
  season?: number;
  episode?: number;
  absoluteEpisode?: number;
  episodeTitle?: string;
  kind?: AnimeEpisodeKind;
  anilistId?: number;
  malId?: number;
  tmdbId?: number;
  /** Explicit mapping only. The resolver never invents cour/season boundaries. */
  episodeMap?: EpisodeNumberMapping[];
}

export interface ParsedAnimeRelease {
  raw: string;
  title: string;
  season?: number;
  episode?: number;
  absoluteEpisode?: number;
  kind: AnimeEpisodeKind;
  releaseGroup?: string;
  version?: number;
  confidence: number;
  numbering: "season" | "absolute" | "unknown";
}

export interface EpisodeResolution {
  matched: boolean;
  confidence: number;
  numbering: "season" | "absolute" | "mapped" | "unknown";
  requested?: { season?: number; episode?: number; absoluteEpisode?: number };
  parsed?: { season?: number; episode?: number; absoluteEpisode?: number };
  reason: string;
}

export interface ResolvedAnimeEpisode {
  anime: AnimeIdentity;
  season?: number;
  episode?: number;
  absoluteEpisode?: number;
  confidence: number;
  matchedBy: "external-id" | "canonical-title" | "alias" | "unresolved";
  episodeResolution?: EpisodeResolution;
  parsedRelease?: ParsedAnimeRelease;
}
