import type { FastifyInstance } from "fastify";
import type { SubtitleRequest, SubtitleResponseItem } from "../domain/subtitle.js";
import { ProviderRegistry } from "../providers/registry.js";
import { rankCandidates } from "../intelligence/ranker.js";
import type { AnimeResolver } from "../anime/resolver.js";

const addonId = "community.subtitles-plus";
const addonName = "Subtitles+";

function normalizeLanguage(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized === "en" || normalized === "english") return "eng";
  return normalized;
}

export async function registerAddonRoutes(app: FastifyInstance, registry: ProviderRegistry, animeResolver?: AnimeResolver): Promise<void> {
  app.get("/manifest.json", async (_request, reply) => reply.send({
    id: addonId, version: "0.4.0", name: addonName,
    description: "Anime-first subtitle discovery powered by Smart Subtitles",
    resources: ["subtitles"], types: ["movie", "series"],
    idPrefixes: ["tt", "kitsu", "mal", "anilist"], catalogs: [],
    behaviorHints: { configurable: true, configurationRequired: false },
  }));

  app.get<{ Params: { type: string; videoId: string } }>("/subtitles/:type/:videoId.json", async (request, reply) => {
    const type = request.params.type;
    if (type !== "movie" && type !== "series") return reply.code(400).send({ error: "Unsupported media type" });

    const query = request.query as Record<string, string | undefined>;
    const videoSize = query.videoSize === undefined ? undefined : Number(query.videoSize);
    const season = query.season === undefined ? undefined : Number(query.season);
    const episode = query.episode === undefined ? undefined : Number(query.episode);
    const absoluteEpisode = query.absoluteEpisode === undefined ? undefined : Number(query.absoluteEpisode);

    if ([videoSize, season, episode, absoluteEpisode].some(value => value !== undefined && (!Number.isFinite(value) || value < 0))) {
      return reply.code(400).send({ error: "Numeric subtitle query parameters must be finite, non-negative numbers" });
    }

    const subtitleRequest: SubtitleRequest = {
      type,
      videoId: request.params.videoId,
      filename: query.filename,
      videoHash: query.videoHash,
      videoSize,
      language: normalizeLanguage(query.language ?? process.env.DEFAULT_LANGUAGE ?? "eng"),
    };

    // Anime identity enrichment is deliberately non-fatal: subtitle providers
    // can still respond if AniList is unavailable or the ID is not anime-aware.
    if (type === "series" && animeResolver && query.filename) {
      try {
        const resolved = await animeResolver.resolve({
          title: query.title ?? query.filename,
          filename: query.filename,
          season,
          episode,
          absoluteEpisode,
        });
        if (resolved?.episodeResolution && !resolved.episodeResolution.matched && resolved.episodeResolution.numbering !== "unknown") {
          return reply.send({ subtitles: [], diagnostics: { animeMatched: true, episodeMatch: false, reason: resolved.episodeResolution.reason } });
        }
      } catch (error) {
        app.log.warn({ err: error }, "Anime metadata enrichment failed; continuing without it");
      }
    }

    const animeOnly = type === "series" && /^(kitsu|mal|anilist):/i.test(subtitleRequest.videoId);
    const providers = registry.list(animeOnly);

    // Credentials are intentionally empty until authenticated, per-installation
    // settings storage is implemented. Adapters must return no results without keys.
    const settled = await Promise.allSettled(providers.map(provider => provider.search(subtitleRequest, {})));
    const candidates = settled.flatMap(result => result.status === "fulfilled" ? result.value : []);
    const ranked = rankCandidates(candidates, subtitleRequest);
    const subtitles: SubtitleResponseItem[] = ranked.filter(item => item.downloadUrl).map(item => ({
      id: `${item.provider}:${item.providerId}`,
      url: item.downloadUrl!,
      lang: item.language,
      addon: `${item.label} · ${item.score.toFixed(0)}/100`,
    }));

    return reply.send({ subtitles });
  });
}
