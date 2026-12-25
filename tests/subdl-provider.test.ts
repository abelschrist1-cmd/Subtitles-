import { afterEach, describe, expect, it, vi } from "vitest";
import { SubDLProvider } from "../src/providers/subdl.js";

describe("SubDLProvider v2", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses filename-scoped v2 search and normalizes community fan dubtitle results", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: true,
      match: { confidence: "high", season: 1, episode: 6 },
      subtitles: [{
        n_id: "sub-1",
        release_name: "[SubsPlease] Sousou no Frieren - 06 (1080p) [DUBTITLES]",
        match_score: 0.96,
        unpack_files: [{
          file_n_id: "file-1",
          name: "[SubsPlease] Sousou no Frieren - 06 [DUBTITLES].ass",
          release_name: "[SubsPlease] Sousou no Frieren - 06",
          url: "https://dl.subdl.com/subtitle/sub-1/file-1",
          language: "english",
          format: "ass",
          season: 1,
          episode: 6
        }]
      }]
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const provider = new SubDLProvider();
    const results = await provider.search({
      type: "series", videoId: "tt123", filename: "[SubsPlease] Sousou no Frieren - S01E06.mkv",
      language: "eng", season: 1, episode: 6
    }, { subdlApiKey: "test-key" });

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      provider: "subdl", providerId: "file-1", language: "eng", format: "ass",
      filenameMatch: 0.96, episodeMatch: true, completeness: "full-dubtitle",
      origin: "fan-made", releaseGroup: "SubsPlease",
      downloadUrl: "https://dl.subdl.com/subtitle/sub-1/file-1"
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/api/v2/files/search?");
    expect(String(url)).toContain("episode_scope=exact");
    expect(init.headers.Authorization).toBe("Bearer test-key");
  });

  it("uses the documented title/IMDb search when no filename is available", async () => {
    const emptyResponse = () => new Response(JSON.stringify({ status: true, subtitles: [] }), { status: 200 });
    const fetchMock = vi.fn().mockResolvedValueOnce(emptyResponse()).mockResolvedValueOnce(emptyResponse());
    vi.stubGlobal("fetch", fetchMock);
    await new SubDLProvider().search({ type: "movie", videoId: "tt0133093", title: "The Matrix", language: "eng" }, { subdlApiKey: "key" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/api/v2/subtitles/search?");
    expect(String(fetchMock.mock.calls[0][0])).toContain("imdb_id=tt0133093");
    expect(String(fetchMock.mock.calls[1][0])).toContain("film_name=The+Matrix");
  });



  it("falls back from an empty P2P IMDb lookup to the resolved display title", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: true, subtitles: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: true,
        match: { confidence: "high", season: 2, episode: 3 },
        subtitles: [{ n_id: "p2p-title-hit", unpack_files: [{
          file_n_id: "p2p-title-file",
          name: "Naruto Shippuuden 027.ass",
          release_name: "[Fansub] Naruto Shippuuden 027",
          url: "https://dl.subdl.com/subtitle/p2p-title.ass",
          language: "en", format: "ass", season: 2, episode: 3
        }]}]
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const results = await new SubDLProvider().search({
      type: "series", videoId: "tt0988824", title: "Naruto Shippuden",
      language: "eng", season: 2, episode: 3
      // Deliberately no filename, hash or size: typical metadata-poor P2P path.
    }, { subdlApiKey: "test-key" });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain("imdb_id=tt0988824");
    expect(String(fetchMock.mock.calls[1][0])).toContain("film_name=Naruto+Shippuden");
    expect(results).toHaveLength(1);
    expect(results[0].providerId).toBe("p2p-title-file");
    expect(results[0].episodeMatch).toBe(true);
  });

  it("uses IMDb ID first, then searches canonical anime title and native aliases", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: true, subtitles: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: true, subtitles: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: true,
        subtitles: [{ n_id: "native-hit", tags: ["full dubtitles"], unpack_files: [{
          file_n_id: "native-file", name: "Gekijouban Naruto.ass",
          url: "https://dl.subdl.com/subtitle/native.ass", language: "en", format: "ass"
        }]}]
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const results = await new SubDLProvider().search({
      type: "movie", videoId: "tt3717532", title: "The Last: Naruto the Movie",
      animeAliases: ["ザ・ラスト -ナルト・ザ・ムービー-"],
      animeId: 2144, language: "eng", isAnime: true
    }, { subdlApiKey: "test-key" });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[0][0])).toContain("imdb_id=tt3717532");
    expect(String(fetchMock.mock.calls[1][0])).toContain("film_name=The+Last%3A+Naruto+the+Movie");
    expect(String(fetchMock.mock.calls[2][0])).toContain("film_name=%E3%82%B6");
    expect(results.map(result => result.providerId)).toContain("native-file");
  });


  it("rejects a same-number episode from the wrong season", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: true,
        match: { confidence: "high", season: 2, episode: 6 },
        subtitles: [{ n_id: "wrong-season", tags: ["full dubtitles"], unpack_files: [{
          file_n_id: "wrong-season-file", name: "Anime.S02E06.DUBTITLES.ass",
          url: "https://dl.subdl.com/subtitle/wrong-season.ass", language: "en", format: "ass",
          season: 2, episode: 6
        }]}]
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: true, subtitles: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const results = await new SubDLProvider().search({
      type: "series", videoId: "tt1234567", title: "Anime",
      filename: "Anime.S01E06.1080p.WEB.mkv", language: "eng",
      season: 1, episode: 6, isAnime: true
    }, { subdlApiKey: "test-key" });

    expect(results[0]?.episodeMatch).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not treat an episode number without a season as a verified season match", async () => {
    const ambiguousPayload = () => new Response(JSON.stringify({
      status: true,
      match: { confidence: "high", episode: 6 },
      subtitles: [{ n_id: "ambiguous", tags: ["full dubtitles"], unpack_files: [{
        file_n_id: "ambiguous-file", name: "Anime Episode 06.ass",
        url: "https://dl.subdl.com/subtitle/ambiguous.ass", language: "en", format: "ass"
      }]}]
    }), { status: 200 });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(ambiguousPayload())
      .mockResolvedValueOnce(ambiguousPayload());
    vi.stubGlobal("fetch", fetchMock);

    const results = await new SubDLProvider().search({
      type: "series", videoId: "tt1234567", title: "Anime",
      filename: "Anime.S02E06.1080p.WEB.mkv", language: "eng",
      season: 2, episode: 6, isAnime: true
    }, { subdlApiKey: "test-key" });

    expect(results[0]?.episodeMatch).toBeUndefined();
    // An ambiguous full-dubtitle cannot terminate discovery as a verified hit.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  
  it("maps absolute fansub episode numbers to the requested Nuvio season episode", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: true,
      subtitles: [{ n_id: "absolute-pack", tags: ["full dubtitles"], unpack_files: [{
        file_n_id: "absolute-file", name: "Anime - 027 [DUBTITLES].ass",
        url: "https://dl.subdl.com/subtitle/absolute.ass", language: "en", format: "ass"
      }]}]
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const results = await new SubDLProvider().search({
      type: "series", videoId: "tt1234567", title: "Anime",
      filename: "Anime.S02E03.mkv", language: "eng",
      season: 2, episode: 3, isAnime: true,
      episodeMap: [{ season: 2, episode: 3, absolute: 27 }]
    }, { subdlApiKey: "test-key" });

    expect(results).toHaveLength(1);
    expect(results[0].episodeMatch).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

    it("rejects untrusted download hosts and avoids requests without a per-installation key", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        subtitles: [{ file_name: "Bad.srt", url: "https://evil.example/steal.srt", lang: "english" }]
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: true, subtitles: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new SubDLProvider();
    const empty = await provider.search({ type: "movie", videoId: "tt1", language: "eng", filename: "Movie.mkv" }, {});
    expect(empty).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    const results = await provider.search({ type: "movie", videoId: "tt1", language: "eng", filename: "Movie.mkv" }, { subdlApiKey: "key" });
    expect(results).toEqual([]);
  });
  it("falls back to title/IMDb search when exact filename search has no usable files", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: true, subtitles: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: true,
        subtitles: [{
          n_id: "fallback-sub",
          unpack_files: [{
            file_n_id: "fallback-file",
            name: "Anime Episode 06.ass",
            url: "https://dl.subdl.com/subtitle/fallback.ass",
            language: "en",
            format: "ass",
            season: 1,
            episode: 6
          }]
        }]
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const results = await new SubDLProvider().search({
      type: "series", videoId: "tt1234567", title: "Anime Title",
      filename: "[Group] Anime Title S01E06.mkv", language: "eng", season: 1, episode: 6
    }, { subdlApiKey: "test-key" });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/files/search?");
    expect(String(fetchMock.mock.calls[1][0])).toContain("/subtitles/search?");
    expect(String(fetchMock.mock.calls[1][0])).toContain("film_name=Anime+Title");
    expect(results).toHaveLength(1);
    expect(results[0].providerId).toBe("fallback-file");
  });

  it("broadens an anime search when the exact release only returns dialogue", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: true,
        match: { confidence: "high", season: 1, episode: 6 },
        subtitles: [{ n_id: "dialogue-pack", unpack_files: [{
          file_n_id: "dialogue-file", name: "Anime.S01E06.Dialogue.srt",
          url: "https://dl.subdl.com/subtitle/dialogue.srt", language: "en",
          format: "srt", season: 1, episode: 6
        }]}]
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        status: true,
        subtitles: [{ n_id: "dubtitle-pack", tags: ["full dubtitles"], unpack_files: [{
          file_n_id: "dubtitle-file", name: "Anime.S01E06.ass",
          url: "https://dl.subdl.com/subtitle/dubtitle.ass", language: "en",
          format: "ass", season: 1, episode: 6
        }]}]
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const results = await new SubDLProvider().search({
      type: "series", videoId: "tt1234567", title: "Anime",
      filename: "Anime.S01E06.1080p.WEB.mkv", language: "eng",
      season: 1, episode: 6, isAnime: true
    }, { subdlApiKey: "test-key" });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results.map(result => result.completeness)).toContain("full-dubtitle");
    expect(results.map(result => result.completeness)).toContain("dialogue");
  });

});
