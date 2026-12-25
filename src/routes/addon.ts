import type { FastifyInstance } from "fastify";
import type { SubtitleRequest, SubtitleResponseItem } from "../domain/subtitle.js";
import { ProviderRegistry } from "../providers/registry.js";
import { rankCandidates, canonicalLanguage } from "../intelligence/ranker.js";
import type { AnimeResolver } from "../anime/resolver.js";

const addonId = "community.subtitles-plus";
const addonName = "Subtitles+";
const PROVIDER_DEADLINE_MS = 7_000;
const MAX_QUERY_LENGTH = 500;

function normalizeLanguage(value: string): string {
  return canonicalLanguage(value || "eng");
}

function optionalPositiveInteger(value: string | undefined, field: string, allowZero = false): number | undefined {
  if (value === undefined || value === "") return undefined;
  if (!/^\\d{1,5}$/.test(value)) throw new Error(`${field} must be a positive whole number`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < (allowZero ? 0 : 1)) throw new Error(`${field} must be a positive whole number`);
  return parsed;
}

function boundedText(value: string | undefined, field: string, max = MAX_QUERY_LENGTH): string | undefined {
  if (value === undefined) return undefined;
  const normalized = value.trim();
  if (normalized.length > max) throw new Error(`${field} is too long`);
  return normalized || undefined;
}

async function withDeadline<T>(promise: Promise<T>, providerId: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${providerId} search exceeded ${PROVIDER_DEADLINE_MS}ms`)), PROVIDER_DEADLINE_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function registerAddonRoutes(app: FastifyInstance, registry: ProviderRegistry, animeResolver?: AnimeResolver): Promise<void> {
  app.get("/manifest.json", async (_request, reply) => reply.send({
    id: addonId, version: "0.5.0", name: addonName,
    description: "Anime-first subtitle discovery powered by Smart Subtitles",
    resources: ["subtitles"], types: ["movie", "series"],
    idPrefixes: ["tt", "kitsu", "mal", "anilist"], catalogs: [],
    behaviorHints: { configurable: true, configurationRequired: false },
  }));

  app.get<{ Params: { type: string; videoId: string } }>("/subtitles/:type/:videoId.json", async (request, reply) => {
    const type = request.params.type;
    if (type !== "movie" && type !== "series") return reply.code(400).send({ error: "Unsupported media type" });
    if (!request.params.videoId || request.params.videoId.length > 180) return reply.code(400).send({ error: "Invalid video ID" });

    const query = request.query as Record<string, string | undefined>;
    let videoSize: number | undefined, season: number | undefined, episode: number | undefined, absoluteEpisode: number | undefined;
    let filename: string | undefined, title: string | undefined, videoHash: string | undefined;
    try {
      videoSize = optionalPositiveInteger(query.videoSize, "videoSize");
      season = optionalPositiveInteger(query.season, "season", true);
      episode = optionalPositiveInteger(query.episode, "episode");
      absoluteEpisode = optionalPositiveInteger(query.absoluteEpisode, "absoluteEpisode");
      filename = boundedText(query.filename, "filename");
      title = boundedText(query.title, "title", 180);
      videoHash = boundedText(query.videoHash, "videoHash", 128)?.toLowerCase();
      if (videoHash && !/^[a-f0-9]{16,64}$/.test(videoHash)) throw new Error("videoHash must be a hexadecimal hash");
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : "Invalid subtitle request" });
    }

    const subtitleRequest: SubtitleRequest = {
      type, videoId: request.params.videoId, filename, videoHash, videoSize,
      language: normalizeLanguage(query.language ?? process.env.DEFAULT_LANGUAGE ?? "eng"),
      title, season, episode, absoluteEpisode,
    };

    if (type === "series" && animeResolver && filename) {
      try {
        const resolved = await withDeadline(animeResolver.resolve({
          title: title ?? filename, filename, season, episode, absoluteEpisode,
        }), "anime metadata");
        if (resolved?.episodeResolution && !resolved.episodeResolution.matched && resolved.episodeResolution.numbering !== "unknown") {
          return reply.send({ subtitles: [], diagnostics: { animeMatched: true, episodeMatch: false, reason: resolved.episodeResolution.reason } });
        }
      } catch (error) {
        app.log.warn({ err: error }, "Anime metadata enrichment failed; continuing with provider search");
      }
    }

    const animeOnly = type === "series" && /^(kitsu|mal|anilist):/i.test(subtitleRequest.videoId);
    const providers = registry.list(animeOnly);
    const settled = await Promise.allSettled(providers.map(provider =>
      withDeadline(provider.search(subtitleRequest, {}), provider.id)
    ));
    const candidates = settled.flatMap(result => result.status === "fulfilled" ? result.value : []);
    for (let index = 0; index < settled.length; index++) {
      const result = settled[index];
      if (result.status === "rejected") app.log.warn({ provider: providers[index].id, err: result.reason }, "Subtitle provider search failed");
    }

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
