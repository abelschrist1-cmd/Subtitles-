import { describe, expect, it, vi } from "vitest";
import { ImdbTitleResolver } from "../src/anime/imdb-title-resolver.js";

describe("ImdbTitleResolver", () => {
  it("resolves an IMDb movie ID into a metadata title", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      meta: { name: "The Last: Naruto the Movie", year: 2014, type: "movie" },
    }), { status: 200, headers: { "content-type": "application/json" } }));
    const resolver = new ImdbTitleResolver("https://metadata.test/meta", 60_000, fetcher);
    await expect(resolver.resolve("movie", "tt3717532")).resolves.toEqual({
      title: "The Last: Naruto the Movie", year: 2014, type: "movie",
    });
    expect(fetcher).toHaveBeenCalledWith(
      "https://metadata.test/meta/movie/tt3717532.json",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("caches repeated IMDb lookups", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      meta: { name: "Naruto", year: 2002 },
    }), { status: 200 }));
    const resolver = new ImdbTitleResolver("https://metadata.test/meta", 60_000, fetcher);
    await resolver.resolve("series", "tt0409591");
    await resolver.resolve("series", "tt0409591");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed IDs without making a network request", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const resolver = new ImdbTitleResolver("https://metadata.test/meta", 60_000, fetcher);
    await expect(resolver.resolve("movie", "Naruto")).resolves.toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("fails open when metadata is unavailable", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"));
    const resolver = new ImdbTitleResolver("https://metadata.test/meta", 60_000, fetcher);
    await expect(resolver.resolve("movie", "tt3717532")).resolves.toBeNull();
  });
});
