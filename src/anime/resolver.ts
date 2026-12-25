import type { AnimeEpisodeRequest, AnimeIdentity, ResolvedAnimeEpisode } from "./types.js";
import { parseAnimeRelease } from "./release-parser.js";
import { resolveEpisodeNumbering } from "./episode-resolver.js";
import { titleSimilarity, uniqueTitleVariants } from "./title-normalizer.js";

export interface AnimeMetadataAdapter {
  search(title: string, identifiers?: Pick<AnimeEpisodeRequest, "anilistId" | "malId">): Promise<AnimeIdentity[]>;
}
export interface AnimeResolverOptions { minimumTitleConfidence?: number; maximumSearchVariants?: number; }

export class AnimeResolver {
  constructor(private readonly adapters: AnimeMetadataAdapter[] = [], private readonly options: AnimeResolverOptions = {}) {}

  async resolve(input: AnimeEpisodeRequest): Promise<ResolvedAnimeEpisode | null> {
    const parsed = input.filename ? parseAnimeRelease(input.filename) : undefined;
    const variants = uniqueTitleVariants([input.title, parsed?.title, input.episodeTitle])
      .slice(0, this.options.maximumSearchVariants ?? 3);
    const hasExternalId = input.anilistId !== undefined || input.malId !== undefined;
    const queries = hasExternalId ? [""] : variants;
    if (!queries.length) return null;

    // Run title variants concurrently; a slow alias lookup no longer serializes
    // every other lookup. Promise.allSettled keeps metadata outages fail-open.
    const lookups = this.adapters.flatMap(adapter => queries.map(title =>
      adapter.search(title, { anilistId: input.anilistId, malId: input.malId })
    ));
    const settled = await Promise.allSettled(lookups);
    const candidates = new Map<string, { anime: AnimeIdentity; score: number; matchedBy: ResolvedAnimeEpisode["matchedBy"] }>();

    for (const result of settled) {
      if (result.status !== "fulfilled") continue;
      for (const anime of result.value) {
        // A movie request must resolve to an anime movie, not a same-name TV
        // series. This keeps anime-first provider routing precise.
        if (input.kind === "movie" && anime.format !== "MOVIE") continue;
        const id = anime.anilistId ? `anilist:${anime.anilistId}` : anime.malId ? `mal:${anime.malId}` : anime.canonicalTitle;
        const idMatch = (input.anilistId !== undefined && anime.anilistId === input.anilistId)
          || (input.malId !== undefined && anime.malId === input.malId);
        if (hasExternalId && !idMatch) continue;
        const titleVariants = uniqueTitleVariants([anime.canonicalTitle, ...anime.aliases]);
        const score = Math.max(0, ...titleVariants.map(alias => titleSimilarity(input.title, alias)),
          ...(parsed ? titleVariants.map(alias => titleSimilarity(parsed.title, alias)) : []));
        const finalScore = idMatch ? 1 : score;
        const normalizedInput = input.title.trim().toLocaleLowerCase("en");
        const canonicalExact = anime.canonicalTitle.trim().toLocaleLowerCase("en") === normalizedInput;
        const aliasExact = anime.aliases.some(alias => alias.trim().toLocaleLowerCase("en") === normalizedInput);
        const matchedBy = idMatch ? "external-id" : canonicalExact ? "canonical-title" : aliasExact ? "alias" : "canonical-title";
        const previous = candidates.get(id);
        if (!previous || finalScore > previous.score) candidates.set(id, { anime, score: finalScore, matchedBy });
      }
    }

    const best = [...candidates.values()].sort((a, b) => b.score - a.score)[0];
    if (!best || best.score < (this.options.minimumTitleConfidence ?? 0.72)) return null;
    const episodeResolution = parsed ? resolveEpisodeNumbering(input, parsed) : undefined;
    return {
      anime: best.anime, season: input.season ?? parsed?.season, episode: input.episode ?? parsed?.episode,
      absoluteEpisode: input.absoluteEpisode ?? parsed?.absoluteEpisode, confidence: best.score,
      matchedBy: best.matchedBy, episodeResolution, parsedRelease: parsed,
    };
  }
}
