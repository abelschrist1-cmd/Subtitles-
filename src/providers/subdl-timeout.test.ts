import { afterEach, describe, expect, it, vi } from "vitest";
import { SubDLProvider } from "./subdl.js";

describe("SubDL bounded fallback", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("continues with canonical-title search when the initial lookup times out", async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new DOMException("The operation timed out", "TimeoutError"))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: true,
        subtitles: [{
          file_n_id: "naruto-s02e03",
          file_name: "Naruto Shippuden S02E03.ass",
          url: "https://dl.subdl.com/subtitle/naruto.ass",
          language: "en",
          tags: ["dubtitle"],
        }],
      }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const results = await new SubDLProvider().search({
      type: "series",
      videoId: "tt0988824",
      title: "Naruto Shippuden",
      language: "eng",
      season: 2,
      episode: 3,
      isAnime: true,
    }, { subdlApiKey: "test-key" });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const fallbackUrl = new URL(String(fetchMock.mock.calls[1][0]));
    expect(fallbackUrl.searchParams.get("film_name")).toBe("Naruto Shippuden");
    expect(results).toHaveLength(1);
    expect(results[0].episodeMatch).toBe(true);
    expect(results[0].completeness).toBe("full-dubtitle");
  });

  it("does not hide provider errors other than timeouts", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("SubDL rate limit reached")));
    await expect(new SubDLProvider().search({
      type: "series",
      videoId: "tt0988824",
      title: "Naruto Shippuden",
      language: "eng",
      season: 2,
      episode: 3,
      isAnime: true,
    }, { subdlApiKey: "test-key" })).rejects.toThrow("SubDL rate limit reached");
  });
});
