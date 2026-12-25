import type { AnimeEpisodeRequest, AnimeIdentity, ResolvedAnimeEpisode } from "./types.js";
import { parseAnimeRelease } from "./release-parser.js";
import { resolveEpisodeNumbering } from "./episode-resolver.js";
import { titleSimilarity, uniqueTitleVariants } from "./title-normalizer.js";

export interface AnimeMetadataAdapter {
  search(title: string, identifiers?: Pick<AnimeEpisodeRequest, "anilistId" | "malId">): Promise<AnimeIdentity[]>;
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
    const searchTitles = uniqueTitleVariants([input.title, parsed?.title, input.episodeTitle])
      .slice(0, this.options.maximumSearchVariants ?? 3);
    const candidates = new Map<string, { anime: AnimeIdentity; score: number; matchedBy: ResolvedAnimeEpisode["matchedBy"] }>();

    for (const adapter of this.adapters) {
      const queries = searchTitles.length ? searchTitles : [""];
      if (input.anilistId !== undefined || input.malId !== undefined) queries.unshift("");
      for (const title of [...new Set(queries)]) {
        try {
          const results = await adapter.search(title, { anilistId: input.anilistId, malId: input.malId });
          for (const anime of results) {
            const id = anime.anilistId ? `anilist:${anime.anilistId}` : anime.malId ? `mal:${anime.malId}` : anime.canonicalTitle;
            const hasExternalId = input.anilistId !== undefined || input.malId !== undefined;
            const idMatch = (input.anilistId !== undefined && anime.anilistId === input.anilistId)
              || (input.malId !== undefined && anime.malId === input.malId);
            if (hasExternalId && !idMatch) continue;
            const variants = uniqueTitleVariants([anime.canonicalTitle, ...anime.aliases]);
            const score = Math.max(0, ...variants.map(alias => titleSimilarity(input.title, alias)),
              ...(parsed ? variants.map(alias => titleSimilarity(parsed.title, alias)) : []));
            const finalScore = idMatch ? 1 : score;
            const normalizedInput = input.title.trim().toLocaleLowerCase("en");
            const canonicalExact = anime.canonicalTitle.trim().toLocaleLowerCase("en") === normalizedInput;
            const aliasExact = anime.aliases.some(alias => alias.trim().toLocaleLowerCase("en") === normalizedInput);
            const matchedBy = idMatch ? "external-id"
              : canonicalExact ? "canonical-title"
              : aliasExact ? "alias"
              : "canonical-title";
            const previous = candidates.get(id);
            if (!previous || finalScore > previous.score) candidates.set(id, { anime, score: finalScore, matchedBy });
          }
        } catch {
          // One metadata outage must not prevent other adapters from resolving.
        }
      }
    }

    const best = [...candidates.values()].sort((a, b) => b.score - a.score)[0];
    const threshold = this.options.minimumTitleConfidence ?? 0.72;
    if (!best || best.score < threshold) return null;

    const episodeResolution = parsed ? resolveEpisodeNumbering(input, parsed) : undefined;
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
