import { afterEach, describe, expect, it, vi } from "vitest";
import { AniListAdapter } from "../src/anime/anilist-adapter.js";

describe("AniListAdapter request efficiency", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("deduplicates concurrent lookups for the same title", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: { Page: { media: [{
        id: 154587, idMal: 52991, format: "TV", episodes: 28, seasonYear: 2023,
        title: { english: "Frieren: Beyond Journey's End", romaji: "Sousou no Frieren", native: "葬送のフリーレン" },
        synonyms: ["Frieren"]
      }] } }
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new AniListAdapter();
    const [first, second] = await Promise.all([adapter.search("Frieren"), adapter.search("Frieren")]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first[0].anilistId).toBe(154587);
    expect(second[0].aliases).toContain("Sousou no Frieren");
  });
});
