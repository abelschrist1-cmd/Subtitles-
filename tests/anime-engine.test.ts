import { describe, expect, it } from "vitest";
import { normalizeAnimeTitle, titleSimilarity } from "../src/anime/title-normalizer.js";
import { parseAnimeRelease } from "../src/anime/release-parser.js";
import { resolveEpisodeNumbering } from "../src/anime/episode-resolver.js";
import type { AnimeEpisodeRequest } from "../src/anime/types.js";

describe("anime title intelligence", () => {
  it("normalizes punctuation and unicode consistently", () => {
    expect(normalizeAnimeTitle("SPY×FAMILY")).toBe("spy family");
    expect(titleSimilarity("Shingeki no Kyojin", "Shingeki no Kyojin")).toBe(1);
  });

  it("extracts season/episode from common fansub release names", () => {
    const parsed = parseAnimeRelease("[SubsPlease] Frieren - S01E06 (1080p) [ABC].mkv");
    expect(parsed.season).toBe(1);
    expect(parsed.episode).toBe(6);
    expect(parsed.numbering).toBe("season");
    expect(parsed.releaseGroup).toBe("SubsPlease");
  });

  it("understands compact season notation and bracketed absolute episode numbers", () => {
    const season = parseAnimeRelease("[Group] Anime Name S02 - 03 [1080p].mkv");
    expect(season.season).toBe(2);
    expect(season.episode).toBe(3);
    const absolute = parseAnimeRelease("[Group] Anime Name [12] [1080p].mkv");
    expect(absolute.absoluteEpisode).toBe(12);
  });

  it("extracts absolute episode numbers and release group", () => {
    const parsed = parseAnimeRelease("[Erai-raws] Naruto Shippuden - 143 [1080p].mkv");
    expect(parsed.absoluteEpisode).toBe(143);
    expect(parsed.numbering).toBe("absolute");
  });

  it("does not confuse absolute numbering with season numbering without a map", () => {
    const request: AnimeEpisodeRequest = { title: "Naruto", season: 2, episode: 3 };
    const parsed = parseAnimeRelease("[Group] Naruto - 055 [1080p].mkv");
    const result = resolveEpisodeNumbering(request, parsed);
    expect(result.matched).toBe(false);
    expect(result.reason).toContain("explicit episode map");
  });

  it("uses an explicit mapping when supplied", () => {
    const request: AnimeEpisodeRequest = {
      title: "Naruto", season: 2, episode: 3,
      episodeMap: [{ absolute: 55, season: 2, episode: 3 }],
    };
    const parsed = parseAnimeRelease("[Group] Naruto - 055 [1080p].mkv");
    expect(resolveEpisodeNumbering(request, parsed).matched).toBe(true);
  });

  it("recognizes OVA and movie markers", () => {
    expect(parseAnimeRelease("[Group] Anime Title OVA 02 [1080p].mkv").kind).toBe("ova");
    expect(parseAnimeRelease("Anime Title Movie 2024 1080p").kind).toBe("movie");
  });
});
