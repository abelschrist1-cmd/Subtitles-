export interface ImdbEpisodeMapping {
  absolute: number;
  season: number;
  episode: number;
}

export interface ImdbMetadataTitle {
  title: string;
  year?: number;
  type: "movie" | "series";
  /** Derived only from a complete, contiguous Cinemeta season/episode listing. */
  episodeMap?: ImdbEpisodeMapping[];
}

interface CinemetaVideo {
  season?: number | string;
  episode?: number | string;
}
interface CinemetaPayload {
  meta?: {
    name?: string;
    year?: string | number;
    type?: string;
    videos?: CinemetaVideo[];
  };
}

function positiveInteger(value: unknown): number | undefined {
  const number = typeof value === "number" ? value
    : typeof value === "string" && /^\\d{1,4}$/.test(value) ? Number(value) : undefined;
  return number !== undefined && Number.isInteger(number) && number > 0 ? number : undefined;
}

/**
 * Convert Cinemeta's explicit season/episode list into continuous absolute
 * numbering used by many anime release groups. We refuse to infer a map from
 * incomplete or gapped seasons, because that could attach the wrong episode.
 */
function buildEpisodeMap(videos: CinemetaVideo[] | undefined): ImdbEpisodeMapping[] | undefined {
  if (!videos?.length) return undefined;
  const episodes = videos.flatMap(video => {
    const season = video.season === 0 || video.season === "0" ? 0 : positiveInteger(video.season);
    const episode = positiveInteger(video.episode);
    return season !== undefined && episode !== undefined && season > 0 ? [{ season, episode }] : [];
  }).sort((a, b) => a.season - b.season || a.episode - b.episode);

  if (!episodes.length) return undefined;
  const bySeason = new Map<number, number[]>();
  for (const item of episodes) {
    const list = bySeason.get(item.season) ?? [];
    if (!list.includes(item.episode)) list.push(item.episode);
    bySeason.set(item.season, list);
  }

  const seasons = [...bySeason.keys()].sort((a, b) => a - b);
  if (seasons[0] !== 1) return undefined;
  for (let index = 0; index < seasons.length; index++) {
    if (seasons[index] !== index + 1) return undefined;
    const numbers = bySeason.get(seasons[index])!.sort((a, b) => a - b);
    if (numbers.some((episode, offset) => episode !== offset + 1)) return undefined;
  }

  let absolute = 0;
  return seasons.flatMap(season => bySeason.get(season)!.sort((a, b) => a - b).map(episode => ({
    absolute: ++absolute, season, episode,
  })));
}

/**
 * Resolves Nuvio/Stremio IMDb IDs to a display title and safe season-to-absolute
 * episode map. AniList remains the source of anime canonical titles and aliases.
 */
export class ImdbTitleResolver {
  private readonly cache = new Map<string, { expiresAt: number; value: ImdbMetadataTitle | null }>();
  private readonly inflight = new Map<string, Promise<ImdbMetadataTitle | null>>();

  constructor(
    private readonly endpoint = "https://v3-cinemeta.strem.io/meta",
    private readonly ttlMs = 6 * 60 * 60 * 1000,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async resolve(type: "movie" | "series", imdbId: string): Promise<ImdbMetadataTitle | null> {
    if (!/^tt\\d{5,12}$/i.test(imdbId)) return null;
    const key = `${type}:${imdbId.toLowerCase()}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    if (cached) this.cache.delete(key);
    const pending = this.inflight.get(key);
    if (pending) return pending;

    const request = this.fetchTitle(type, imdbId).then(value => {
      this.cache.set(key, { value, expiresAt: Date.now() + this.ttlMs });
      if (this.cache.size > 500) {
        const oldest = this.cache.keys().next().value;
        if (oldest) this.cache.delete(oldest);
      }
      return value;
    });
    this.inflight.set(key, request);
    try { return await request; }
    finally { if (this.inflight.get(key) === request) this.inflight.delete(key); }
  }

  private async fetchTitle(type: "movie" | "series", imdbId: string): Promise<ImdbMetadataTitle | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4_500);
    try {
      const response = await this.fetcher(
        `${this.endpoint}/${type}/${encodeURIComponent(imdbId)}.json`,
        { headers: { accept: "application/json" }, signal: controller.signal },
      );
      if (!response.ok) return null;
      const payload = await response.json() as CinemetaPayload;
      const title = payload.meta?.name?.trim();
      if (!title) return null;
      const yearValue = Number(payload.meta?.year);
      const episodeMap = type === "series" ? buildEpisodeMap(payload.meta?.videos) : undefined;
      return {
        title,
        ...(Number.isInteger(yearValue) && yearValue >= 1900 && yearValue <= 2100 ? { year: yearValue } : {}),
        type,
        ...(episodeMap ? { episodeMap } : {}),
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
}
