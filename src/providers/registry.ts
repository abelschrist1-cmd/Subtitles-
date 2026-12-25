import type { SubtitleProvider } from "./types.js";
export class ProviderRegistry {
  private readonly providers = new Map<string, SubtitleProvider>();
  register(provider: SubtitleProvider): void {
    if (this.providers.has(provider.id)) throw new Error(`Provider already registered: ${provider.id}`);
    this.providers.set(provider.id, provider);
  }
  list(animeOnly = false): SubtitleProvider[] {
    return [...this.providers.values()].filter(p => !animeOnly || p.supportsAnime);
  }
}
