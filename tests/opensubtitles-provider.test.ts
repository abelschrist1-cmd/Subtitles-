import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenSubtitlesProvider } from "../src/providers/opensubtitles.js";

describe("OpenSubtitlesProvider", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns candidates with temporary URLs resolved through the official download endpoint", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{
          attributes: {
            language: "en",
            release: "Anime.Release.1080p",
            moviehash_match: true,
            files: [{ file_id: 12345, file_name: "Anime.Release.ass" }],
          },
        }],
      }), { status: 200, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        link: "https://dl.opensubtitles.example/subtitle.ass",
        remaining: 4,
      }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const provider = new OpenSubtitlesProvider();
    const results = await provider.search({
      type: "series",
      videoId: "tt123",
      filename: "[Group] Anime S01E02.mkv",
      language: "eng",
    }, { openSubtitlesApiKey: "test-key" });

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      provider: "opensubtitles",
      providerId: "12345",
      language: "eng",
      format: "ass",
      hashMatch: true,
      downloadUrl: "https://dl.opensubtitles.example/subtitle.ass",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain("imdb_id=tt123");
    expect(String(fetchMock.mock.calls[0][0])).toContain("season_number=1");
    expect(String(fetchMock.mock.calls[0][0])).toContain("episode_number=2");
    expect(fetchMock.mock.calls[1][0]).toBe("https://api.opensubtitles.com/api/v1/download");
  });


  it("marks OpenSubtitles releases from a different season as mismatches", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: [{ attributes: {
          language: "en", release: "Anime.S02E06.DUBTITLES",
          files: [{ file_id: 987, file_name: "Anime.S02E06.ass" }]
        }}]
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        link: "https://dl.opensubtitles.example/wrong-season.ass"
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const results = await new OpenSubtitlesProvider().search({
      type: "series", videoId: "tt1234567", title: "Anime",
      filename: "Anime.S01E06.mkv", language: "eng",
      season: 1, episode: 6, isAnime: true
    }, { openSubtitlesApiKey: "test-key" });

    expect(results).toHaveLength(1);
    expect(results[0].episodeMatch).toBe(false);
    expect(String(fetchMock.mock.calls[0][0])).toContain("query=Anime");
  });

    it("does not make network requests when no per-installation key is configured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const provider = new OpenSubtitlesProvider();
    const results = await provider.search({
      type: "movie",
      videoId: "tt123",
      language: "eng",
    }, {});

    expect(results).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
