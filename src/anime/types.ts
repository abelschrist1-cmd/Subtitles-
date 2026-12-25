export interface AnimeIdentity {
  canonicalTitle: string; aliases: string[]; anilistId?: number; malId?: number; tmdbId?: number;
}
export interface AnimeEpisodeRequest {
  title: string; season?: number; episode?: number; absoluteEpisode?: number; imdbId?: string; tmdbId?: string;
}
export interface ResolvedAnimeEpisode {
  anime: AnimeIdentity; season?: number; episode?: number; absoluteEpisode?: number; confidence: number;
  matchedBy: "external-id" | "canonical-title" | "alias" | "unresolved";
}
