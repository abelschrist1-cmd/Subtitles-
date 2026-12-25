import type { AnimeEpisodeRequest, AnimeIdentity, ResolvedAnimeEpisode } from "./types.js";
import { parseAnimeRelease } from "./release-parser.js";
import { resolveEpisodeNumbering } from "./episode-resolver.js";
import { titleSimilarity, uniqueTitleVariants } from "./title-normalizer.js";

export interface AnimeMetadataAdapter {
  search(title: string): Promise<AnimeIdentity[]>;
}

export interface AnimeResolverOptions {
  minimumTitleConfidence?: number;
  maximumSearchVariants?: number;
}

export class AnimeResolver {
  constructor(
    private readonly adapters: AnimeMetadataAdapter[] = [],
    private readonly options: AnimeResolverOptions = {},
  ) {}

  async resolve(input: AnimeEpisodeRequest): Promise<ResolvedAnimeEpisode | null> {
    const parsed = input.filename ? parseAnimeRelease(input.filename) : undefined;
    const searchTitles = uniqueTitleVariants([
      input.title,
      parsed?.title,
      input.episodeTitle,
    ]).slice(0, this.options.maximumSearchVariants ?? 3);

    const candidates = new Map<string, { anime: AnimeIdentity; score: number; matchedBy: ResolvedAnimeEpisode["matchedBy"] }>();
    for (const adapter of this.adapters) {
      for (const title of searchTitles) {
        try {
          const results = await adapter.search(title);
          for (const anime of results) {
            const id = anime.anilistId ? `anilist:${anime.anilistId}` : anime.malId ? `mal:${anime.malId}` : anime.canonicalTitle;
            const variants = uniqueTitleVariants([anime.canonicalTitle, ...anime.aliases]);
            const score = Math.max(0, ...variants.map(alias => titleSimilarity(input.title, alias)), ...(parsed ? variants.map(alias => titleSimilarity(parsed.title, alias)) : []));
            const idMatch = (input.anilistId !== undefined && anime.anilistId === input.anilistId)
              || (input.malId !== undefined && anime.malId === input.malId);
            const finalScore = idMatch ? 1 : score;
            const matchedBy = idMatch ? "external-id" : variants.some(alias => alias.toLowerCase() === input.title.toLowerCase()) ? "canonical-title" : "alias";
            const previous = candidates.get(id);
            if (!previous || finalScore > previous.score) candidates.set(id, { anime, score: finalScore, matchedBy });
          }
        } catch {
          // A provider outage must not prevent other metadata adapters from resolving.
        }
      }
    }

    const best = [...candidates.values()].sort((a, b) => b.score - a.score)[0];
    const threshold = this.options.minimumTitleConfidence ?? 0.72;
    if (!best || best.score < threshold) return null;

    const episodeResolution = parsed
      ? resolveEpisodeNumbering(input, parsed)
      : undefined;
    return {
      anime: best.anime,
      season: input.season ?? parsed?.season,
      episode: input.episode ?? parsed?.episode,
      absoluteEpisode: input.absoluteEpisode ?? parsed?.absoluteEpisode,
      confidence: best.score,
      matchedBy: best.matchedBy,
      episodeResolution,
      parsedRelease: parsed,
    };
  }
}
