export type MediaType = "movie" | "series";
export interface SubtitleRequest {
  type: MediaType;
  videoId: string;
  filename?: string;
  videoHash?: string;
  videoSize?: number;
  language: string;
  title?: string;
  /** Canonical AniList title and alternate titles resolved from the media ID. */
  animeAliases?: string[];
  animeId?: number;
  /** Verified season-to-absolute episode mapping derived from series metadata. */
  episodeMap?: Array<{ absolute: number; season: number; episode: number }>;
  season?: number;
  episode?: number;
  absoluteEpisode?: number;
  isAnime?: boolean;
}
export type SubtitleFormat = "ass" | "srt" | "vtt";
export type SubtitleOrigin = "official" | "fan-made" | "unknown";
export interface SubtitleCandidate {
  provider: string;
  providerId: string;
  language: string;
  format: SubtitleFormat;
  origin?: SubtitleOrigin;
  originEvidence?: string;
  attachments?: string[];
  releaseName?: string;
  releaseGroup?: string;
  hashMatch?: boolean;
  filenameMatch?: number;
  /** Provider-reported release compatibility, normalized to 0..1. */
  releaseMatch?: number;
  episodeMatch?: boolean;
  completeness?: "full-dubtitle" | "signs-songs" | "dialogue" | "machine-dubtitle" | "sdh" | "forced" | "unknown";
  dubtitleEvidence?: "provider-tag" | "release-label" | "metadata" | "none";
  machineGenerated?: boolean;
  machineTranslated?: boolean;
  providerReliability?: number;
  downloadUrl?: string;
}
export interface RankedSubtitle extends SubtitleCandidate { score: number; label: string; }
export interface SubtitleResponseItem { id: string; url: string; lang: string; label?: string; headers?: Record<string, string>; }
