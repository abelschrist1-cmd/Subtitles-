import type { FastifyInstance } from "fastify";
import type { SubtitleRequest, SubtitleResponseItem } from "../domain/subtitle.js";
import { ProviderRegistry } from "../providers/registry.js";
import { rankCandidates } from "../intelligence/ranker.js";
const addonId = "community.smart-subtitle-plus";
const addonName = "Smart Subtitle+";
export async function registerAddonRoutes(app: FastifyInstance, registry: ProviderRegistry): Promise<void> {
  app.get("/manifest.json", async (_request, reply) => reply.send({
    id: addonId, version: "0.1.0", name: addonName,
    description: "Anime-first intelligent subtitle discovery", resources: ["subtitles"],
    types: ["movie", "series"], idPrefixes: ["tt", "kitsu", "mal", "anilist"], catalogs: [],
    behaviorHints: { configurable: true, configurationRequired: false },
  }));
  app.get<{ Params: { type: string; videoId: string } }>("/subtitles/:type/:videoId.json", async (request, reply) => {
    const type = request.params.type;
    if (type !== "movie" && type !== "series") return reply.code(400).send({ error: "Unsupported media type" });
    const query = request.query as Record<string, string | undefined>;
    const subtitleRequest: SubtitleRequest = {
      type, videoId: request.params.videoId, filename: query.filename, videoHash: query.videoHash,
      videoSize: query.videoSize ? Number(query.videoSize) : undefined,
      language: query.language ?? process.env.DEFAULT_LANGUAGE ?? "eng",
    };
    const animeOnly = type === "series" && /^(kitsu|mal|anilist):/i.test(subtitleRequest.videoId);
    const providers = registry.list(animeOnly);
    const settled = await Promise.allSettled(providers.map(p => p.search(subtitleRequest)));
    const candidates = settled.flatMap(result => result.status === "fulfilled" ? result.value : []);
    const ranked = rankCandidates(candidates, subtitleRequest);
    const subtitles: SubtitleResponseItem[] = ranked.filter(item => item.downloadUrl).map(item => ({
      id: `${item.provider}:${item.providerId}`, url: item.downloadUrl!, lang: item.language,
      addon: `${item.label} · ${item.score.toFixed(0)}/100`,
    }));
    return reply.send({ subtitles });
  });
}
