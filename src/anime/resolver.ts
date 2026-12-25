import type { AnimeEpisodeRequest, ResolvedAnimeEpisode } from "./types.js";
/** Anime-first resolver seam. Never guess when season/absolute numbering is ambiguous. */
export interface AnimeMetadataAdapter {
  resolve(input: AnimeEpisodeRequest): Promise<ResolvedAnimeEpisode | null>;
}
export class AnimeResolver {
  constructor(private readonly adapters: AnimeMetadataAdapter[] = []) {}
  async resolve(input: AnimeEpisodeRequest): Promise<ResolvedAnimeEpisode | null> {
    for (const adapter of this.adapters) {
      const result = await adapter.resolve(input);
      if (result && result.confidence >= 0.9) return result;
    }
    return null;
  }
}
