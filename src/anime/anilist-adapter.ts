import type { AnimeIdentity, AnimeFormat, AnimeEpisodeRequest } from "./types.js";
import { uniqueTitleVariants } from "./title-normalizer.js";

interface AniListMedia {
  id: number; idMal?: number | null; format?: string | null; episodes?: number | null; seasonYear?: number | null;
  title?: { romaji?: string | null; english?: string | null; native?: string | null }; synonyms?: string[];
}
interface AniListResponse { data?: { Page?: { media?: AniListMedia[] } }; errors?: Array<{ message?: string }> }
const FORMAT_MAP: Record<string, AnimeFormat> = { TV:"TV", TV_SHORT:"TV_SHORT", MOVIE:"MOVIE", OVA:"OVA", ONA:"ONA", SPECIAL:"SPECIAL" };

export class AniListAdapter {
  private readonly cache = new Map<string, { expiresAt: number; value: AnimeIdentity[] }>();
  private readonly inflight = new Map<string, Promise<AnimeIdentity[]>>();
  constructor(private readonly endpoint = "https://graphql.anilist.co", private readonly ttlMs = 6 * 60 * 60 * 1000) {}

  async search(title: string, identifiers?: Pick<AnimeEpisodeRequest, "anilistId" | "malId">): Promise<AnimeIdentity[]> {
    const key = identifiers?.anilistId ? `anilist:${identifiers.anilistId}`
      : identifiers?.malId ? `mal:${identifiers.malId}` : title.trim().toLocaleLowerCase("en");
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    if (cached) this.cache.delete(key);
    const pending = this.inflight.get(key);
    if (pending) return pending;

    const request = this.fetchSearch(title, identifiers, key);
    this.inflight.set(key, request);
    try { return await request; }
    finally { if (this.inflight.get(key) === request) this.inflight.delete(key); }
  }

  private async fetchSearch(title: string, identifiers: Pick<AnimeEpisodeRequest, "anilistId" | "malId"> | undefined, key: string): Promise<AnimeIdentity[]> {
    const query = `query ($search: String, $id: Int, $idMal: Int) {
      Page(page: 1, perPage: 10) {
        media(search: $search, id: $id, idMal: $idMal, type: ANIME, sort: SEARCH_MATCH) {
          id idMal format episodes seasonYear title { romaji english native } synonyms
        }
      }
    }`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6_500);
    try {
      const response = await fetch(this.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ query, variables: {
          search: identifiers?.anilistId || identifiers?.malId ? undefined : title || undefined,
          id: identifiers?.anilistId, idMal: identifiers?.malId,
        }}),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`AniList returned HTTP ${response.status}`);
      const payload = await response.json() as AniListResponse;
      if (payload.errors?.length) throw new Error(payload.errors[0]?.message ?? "AniList GraphQL error");
      const media = payload.data?.Page?.media ?? [];
      const results = media.map((item): AnimeIdentity => ({
        canonicalTitle: item.title?.english || item.title?.romaji || item.title?.native || title,
        aliases: uniqueTitleVariants([item.title?.english ?? undefined, item.title?.romaji ?? undefined,
          item.title?.native ?? undefined, ...(item.synonyms ?? [])]),
        anilistId: item.id, malId: item.idMal ?? undefined, format: FORMAT_MAP[item.format ?? ""] ?? "UNKNOWN",
        episodeCount: item.episodes ?? undefined, seasonYear: item.seasonYear ?? undefined,
      }));
      this.cache.set(key, { value: results, expiresAt: Date.now() + this.ttlMs });
      if (this.cache.size > 400) {
        const oldest = this.cache.keys().next().value;
        if (oldest) this.cache.delete(oldest);
      }
      return results;
    } finally { clearTimeout(timeout); }
  }
}
