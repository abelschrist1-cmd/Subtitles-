import { describe, expect, it } from "vitest";
import { AnimeResolver, type AnimeMetadataAdapter } from "../src/anime/resolver.js";
import type { AnimeIdentity } from "../src/anime/types.js";

const frieren: AnimeIdentity = {
  canonicalTitle: "Frieren: Beyond Journey's End",
  aliases: ["Sousou no Frieren", "葬送のフリーレン"],
  anilistId: 154587,
  malId: 52991,
  format: "TV",
  episodeCount: 28,
};

describe("AnimeResolver", () => {
  it("resolves romanized aliases to a canonical anime identity", async () => {
    const adapter: AnimeMetadataAdapter = { search: async () => [frieren] };
    const resolver = new AnimeResolver([adapter]);
    const result = await resolver.resolve({
      title: "Sousou no Frieren",
      filename: "[SubsPlease] Sousou no Frieren - 06 (1080p).mkv",
      absoluteEpisode: 6,
    });
    expect(result?.anime.anilistId).toBe(154587);
    expect(result?.matchedBy).toBe("alias");
    expect(result?.episodeResolution?.matched).toBe(true);
  });

  it("uses external IDs as authoritative identity matches", async () => {
    const adapter: AnimeMetadataAdapter = { search: async (_title, ids) => ids?.malId === 52991 ? [frieren] : [] };
    const resolver = new AnimeResolver([adapter]);
    const result = await resolver.resolve({ title: "A title that changed", malId: 52991 });
    expect(result?.matchedBy).toBe("external-id");
    expect(result?.confidence).toBe(1);
  });

  it("does not accept an unrelated title based on weak token overlap", async () => {
    const adapter: AnimeMetadataAdapter = { search: async () => [frieren] };
    const resolver = new AnimeResolver([adapter]);
    const result = await resolver.resolve({ title: "Frieren Cooking Club" });
    expect(result).toBeNull();
  });
});
