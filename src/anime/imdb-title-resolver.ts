export interface ImdbMetadataTitle {
  title: string;
  year?: number;
  type: "movie" | "series";
}

interface CinemetaPayload {
  meta?: { name?: string; year?: string | number; type?: string };
}

/**
 * Resolves Nuvio/Stremio IMDb IDs to a display title before anime matching.
 * Cinemeta is a metadata bridge only; AniList remains the source of anime
 * canonical titles, native titles and aliases.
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
      return {
        title,
        ...(Number.isInteger(yearValue) && yearValue >= 1900 && yearValue <= 2100 ? { year: yearValue } : {}),
        type,
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
}
