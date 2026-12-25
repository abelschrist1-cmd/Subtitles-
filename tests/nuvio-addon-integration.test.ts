import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerAddonRoutes } from "../src/routes/addon.js";
import { ProviderRegistry } from "../src/providers/registry.js";
import type { SubtitleRequest } from "../src/domain/subtitle.js";

describe("Nuvio subtitle addon compatibility", () => {
  let app: ReturnType<typeof Fastify> | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it("parses Nuvio's episode ID and path-encoded stream metadata, then returns a labeled format URL", async () => {
    app = Fastify();
    const search = vi.fn(async (_input: SubtitleRequest) => [{
      provider: "subdl", providerId: "file-06", language: "eng" as const,
      format: "ass" as const, completeness: "full-dubtitle" as const,
      origin: "fan-made" as const, releaseGroup: "SubsPlease",
      episodeMatch: true, downloadUrl: "https://dl.subdl.com/subtitle/file-06"
    }]);
    const registry = new ProviderRegistry();
    registry.register({ id: "subdl", supportsAnime: true, search });
    await registerAddonRoutes(app, registry);

    const response = await app.inject({
      method: "GET",
      url: "/subtitles/series/tt1234567%3A1%3A6/videoHash=0123456789abcdef&videoSize=12345&filename=%5BSubsPlease%5D%20Anime%20S01E06.mkv.json"
    });
    expect(response.statusCode).toBe(200);
    expect(search).toHaveBeenCalledOnce();
    expect(search.mock.calls[0][0]).toMatchObject({
      videoId: "tt1234567", season: 1, episode: 6,
      videoHash: "0123456789abcdef", videoSize: 12345, isAnime: true,
      filename: "[SubsPlease] Anime S01E06.mkv"
    });
    const payload = response.json();
    expect(payload.subtitles).toHaveLength(1);
    expect(payload.subtitles[0].label).toContain("Full Dubtitle");
    expect(payload.subtitles[0].url).toContain("/subtitle-file/track.ass?");
    expect(payload.subtitles[0].addon).toBeUndefined();
  });


  it("only returns anime series subtitles with exact season and episode confirmation", async () => {
    app = Fastify();
    const search = vi.fn(async () => [
      {
        provider: "subdl", providerId: "unknown-episode", language: "eng" as const,
        format: "ass" as const, completeness: "full-dubtitle" as const,
        episodeMatch: undefined, downloadUrl: "https://dl.subdl.com/subtitle/unknown.ass"
      },
      {
        provider: "subdl", providerId: "verified-episode", language: "eng" as const,
        format: "ass" as const, completeness: "full-dubtitle" as const,
        episodeMatch: true, downloadUrl: "https://dl.subdl.com/subtitle/verified.ass"
      }
    ]);
    const registry = new ProviderRegistry();
    registry.register({ id: "subdl", supportsAnime: true, search });
    await registerAddonRoutes(app, registry);

    const response = await app.inject({
      method: "GET",
      url: "/subtitles/series/tt1234567%3A1%3A6/videoHash=0123456789abcdef&videoSize=12345&filename=%5BSubsPlease%5D%20Anime%20S01E06.mkv.json"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().subtitles).toHaveLength(1);
    expect(response.json().subtitles[0].id).toBe("subdl:verified-episode");
  });

    it("recognizes Nuvio anime-prefixed episode IDs as anime requests", async () => {
    app = Fastify();
    const search = vi.fn(async (input: SubtitleRequest) => {
      expect(input).toMatchObject({ videoId: "anilist:123", season: 2, episode: 4, isAnime: true });
      return [];
    });
    const registry = new ProviderRegistry();
    registry.register({ id: "anime", supportsAnime: true, search });
    await registerAddonRoutes(app, registry);
    const response = await app.inject({ method: "GET", url: "/subtitles/series/anilist%3A123%3A2%3A4.json" });
    expect(response.statusCode).toBe(200);
    expect(search).toHaveBeenCalledOnce();
  });

  it("preserves ASS extension for Nuvio and rejects untrusted redirect hosts", async () => {
    app = Fastify();
    await registerAddonRoutes(app, new ProviderRegistry());
    const allowed = await app.inject({
      method: "GET",
      url: "/subtitle-file/track.ass?url=" + encodeURIComponent("https://dl.subdl.com/subtitle/abc")
    });
    expect(allowed.statusCode).toBe(302);
    expect(allowed.headers.location).toBe("https://dl.subdl.com/subtitle/abc");

    const blocked = await app.inject({
      method: "GET",
      url: "/subtitle-file/track.ass?url=" + encodeURIComponent("https://evil.example/track.ass")
    });
    expect(blocked.statusCode).toBe(400);
  });
});
