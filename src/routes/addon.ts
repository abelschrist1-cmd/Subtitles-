import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { SubtitleRequest, SubtitleResponseItem } from "../domain/subtitle.js";
import type { ProviderCredentials } from "../config/credential-vault.js";
import { ProviderRegistry } from "../providers/registry.js";
import { rankCandidates, canonicalLanguage } from "../intelligence/ranker.js";
import { parseAnimeRelease } from "../anime/release-parser.js";
import { extractFansubGroup } from "../intelligence/dubtitle.js";
import type { AnimeResolver } from "../anime/resolver.js";
import type { ImdbTitleResolver } from "../anime/imdb-title-resolver.js";

const addonId = "community.subtitles-plus";
const addonName = "Subtitles+";
const ADDON_VERSION = "1.0.0";
const PROVIDER_DEADLINE_MS = 7_000;
const MAX_QUERY_LENGTH = 500;
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL ?? "https://subtitles-plus-addon.onrender.com").replace(/\/$/, "");
const ALLOWED_DOWNLOAD_HOSTS = new Set([
  "dl.subdl.com", "subdl.com", "www.subdl.com",
  "dl.opensubtitles.com", "dl.opensubtitles.org",
]);

type SubtitleRouteParams = { type: string; videoId: string; extra?: string };

function normalizeLanguage(value: string): string {
  return canonicalLanguage(value || "eng");
}

function optionalPositiveInteger(value: string | undefined, field: string, allowZero = false): number | undefined {
  if (value === undefined || value === "") return undefined;
  if (!/^\d{1,5}$/.test(value)) throw new Error(`${field} must be a positive whole number`);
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

function safeDecode(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

function parseExtraSegment(segment?: string): Record<string, string> {
  if (!segment) return {};
  const values: Record<string, string> = {};
  for (const pair of segment.split("&")) {
    const separator = pair.indexOf("=");
    if (separator <= 0) continue;
    const key = safeDecode(pair.slice(0, separator));
    const value = safeDecode(pair.slice(separator + 1));
    if (key && value) values[key] = value;
  }
  return values;
}

function parseNuvioEpisodeId(type: string, rawId: string): { videoId: string; season?: number; episode?: number } {
  const decoded = rawId;
  if (type !== "series") return { videoId: decoded };
  const imdb = decoded.match(/^(tt\d+):(\d{1,3}):(\d{1,4})$/i);
  if (imdb) return { videoId: imdb[1], season: Number(imdb[2]), episode: Number(imdb[3]) };
  const anime = decoded.match(/^(kitsu|mal|anilist):(\d+):(\d{1,3}):(\d{1,4})$/i);
  if (anime) return { videoId: `${anime[1].toLowerCase()}:${anime[2]}`, season: Number(anime[3]), episode: Number(anime[4]) };
  return { videoId: decoded };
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

function providerCredentials(): ProviderCredentials {
  return {
    ...(process.env.SUBDL_API_KEY ? { subdlApiKey: process.env.SUBDL_API_KEY } : {}),
    ...(process.env.OPENSUBTITLES_API_KEY ? { openSubtitlesApiKey: process.env.OPENSUBTITLES_API_KEY } : {}),
  };
}

function allowedDownloadUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !ALLOWED_DOWNLOAD_HOSTS.has(url.hostname.toLowerCase())) return undefined;
    return url;
  } catch {
    return undefined;
  }
}

function playerCompatibleUrl(format: string, upstream: string): string {
  const url = new URL(`/subtitle-file/track.${format}`, PUBLIC_BASE_URL);
  url.searchParams.set("url", upstream);
  return url.toString();
}

export async function registerAddonRoutes(app: FastifyInstance, registry: ProviderRegistry, animeResolver?: AnimeResolver, imdbTitleResolver?: ImdbTitleResolver): Promise<void> {
  app.get("/manifest.json", async (_request, reply) => reply.send({
    id: addonId, version: ADDON_VERSION, name: addonName,
    description: "Anime-first dubtitle discovery powered by Smart Subtitles",
    resources: ["subtitles"], types: ["movie", "series"],
    idPrefixes: ["tt", "kitsu", "mal", "anilist"], catalogs: [],
    behaviorHints: { configurable: true, configurationRequired: false },
  }));

  const handleSubtitles = async (
    request: FastifyRequest<{ Params: SubtitleRouteParams }>,
    reply: FastifyReply,
  ) => {
    const type = request.params.type;
    if (type !== "movie" && type !== "series") return reply.code(400).send({ error: "Unsupported media type" });
    if (!request.params.videoId || request.params.videoId.length > 220) return reply.code(400).send({ error: "Invalid video ID" });

    // Nuvio encodes videoHash, videoSize and filename in an extra PATH segment,
    // not in the query string. Support both that contract and normal query params.
    const rawPath = request.raw.url?.split("?")[0] ?? "";
    const rawExtra = rawPath.match(/^\/subtitles\/[^/]+\/[^/]+\/(.+)\.json$/)?.[1];
    const pathExtras = parseExtraSegment(rawExtra);
    const query = { ...pathExtras, ...(request.query as Record<string, string | undefined>) };
    const episodeIdentity = parseNuvioEpisodeId(type, request.params.videoId);
    let videoSize: number | undefined, season: number | undefined, episode: number | undefined, absoluteEpisode: number | undefined;
    let filename: string | undefined, title: string | undefined, videoHash: string | undefined;
    try {
      videoSize = optionalPositiveInteger(query.videoSize, "videoSize");
      season = optionalPositiveInteger(query.season, "season", true) ?? episodeIdentity.season;
      episode = optionalPositiveInteger(query.episode, "episode") ?? episodeIdentity.episode;
      absoluteEpisode = optionalPositiveInteger(query.absoluteEpisode, "absoluteEpisode");
      filename = boundedText(query.filename, "filename");
      title = boundedText(query.title, "title", 180);
      videoHash = boundedText(query.videoHash, "videoHash", 128)?.toLowerCase();
      if (videoHash && !/^[a-f0-9]{16,64}$/.test(videoHash)) throw new Error("videoHash must be a hexadecimal hash");
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : "Invalid subtitle request" });
    }

    const parsedRelease = filename ? parseAnimeRelease(filename) : undefined;
    season ??= parsedRelease?.season;
    episode ??= parsedRelease?.episode;
    absoluteEpisode ??= parsedRelease?.absoluteEpisode;
    const suppliedTitle = title;
    const imdbId = /^tt\d{5,12}$/i.test(episodeIdentity.videoId) ? episodeIdentity.videoId : undefined;
    let imdbMetadataTitle: string | undefined;
    let imdbMetadataEpisodeMap: Array<{ absolute: number; season: number; episode: number }> | undefined;
    // IMDb is queried independently of the source filename. The filename is
    // only a fallback hint; the stable media ID supplies the metadata title.
    if (imdbId && imdbTitleResolver) {
      try {
        const metadata = await withDeadline(imdbTitleResolver.resolve(type, imdbId), "IMDb metadata");
        imdbMetadataTitle = metadata?.title;
        imdbMetadataEpisodeMap = metadata?.episodeMap;
      } catch (error) {
        app.log.warn({ err: error, imdbId }, "IMDb title lookup failed; continuing with available title hints");
      }
    }
    const metadataTitle = suppliedTitle ?? imdbMetadataTitle ?? parsedRelease?.title;
    const externalAnimeId = episodeIdentity.videoId.match(/^(anilist|mal):(\d+)$/i);
    const subtitleRequest: SubtitleRequest = {
      type, videoId: episodeIdentity.videoId, filename, videoHash, videoSize,
      language: normalizeLanguage(query.language ?? process.env.DEFAULT_LANGUAGE ?? "eng"),
      title: metadataTitle, season, episode, absoluteEpisode,
      episodeMap: imdbMetadataEpisodeMap,
      isAnime: /^(kitsu|mal|anilist):/i.test(episodeIdentity.videoId) || Boolean(extractFansubGroup(filename ?? "")),
    };

    if (animeResolver && (metadataTitle || filename || externalAnimeId)) {
      try {
        const resolved = await withDeadline(animeResolver.resolve({
          title: metadataTitle ?? parsedRelease?.title ?? "",
          filename, season, episode, absoluteEpisode, episodeMap: imdbMetadataEpisodeMap,
          ...(externalAnimeId?.[1].toLowerCase() === "anilist" ? { anilistId: Number(externalAnimeId[2]) } : {}),
          ...(externalAnimeId?.[1].toLowerCase() === "mal" ? { malId: Number(externalAnimeId[2]) } : {}),
          kind: type === "movie" ? "movie" : "unknown",
        }), "anime metadata");
        if (resolved && (type !== "movie" || resolved.anime.format === "MOVIE")) {
          subtitleRequest.isAnime = true;
          subtitleRequest.title = resolved.anime.canonicalTitle;
          subtitleRequest.animeAliases = resolved.anime.aliases;
          subtitleRequest.animeId = resolved.anime.anilistId;
        }
        if (type === "series" && resolved?.episodeResolution && !resolved.episodeResolution.matched && resolved.episodeResolution.numbering !== "unknown") {
          return reply.send({ subtitles: [], diagnostics: { animeMatched: true, episodeMatch: false, reason: resolved.episodeResolution.reason } });
        }
      } catch (error) {
        app.log.warn({ err: error }, "Anime metadata enrichment failed; continuing with provider search");
      }
    }

    const providers = registry.list(subtitleRequest.isAnime === true);
    const credentials = providerCredentials();
    const settled = await Promise.allSettled(providers.map(provider =>
      withDeadline(provider.search(subtitleRequest, credentials), provider.id)
    ));
    const candidates = settled.flatMap(result => result.status === "fulfilled" ? result.value : []);
    for (let index = 0; index < settled.length; index++) {
      const result = settled[index];
      if (result.status === "rejected") app.log.warn({ provider: providers[index].id, err: result.reason }, "Subtitle provider search failed");
    }

    const ranked = rankCandidates(candidates, subtitleRequest);
    const requiresExactEpisode = subtitleRequest.isAnime === true &&
      subtitleRequest.type === "series" &&
      subtitleRequest.season !== undefined &&
      subtitleRequest.episode !== undefined;
    // Do not hand Nuvio an anime subtitle merely because the series title
    // matches. When Nuvio gives us S/E, the provider result must prove that
    // exact episode through structured metadata or an explicit SxxEyy release.
    const episodeVerified = ranked.filter(item => !requiresExactEpisode || item.episodeMatch === true);
    if (requiresExactEpisode && episodeVerified.length !== ranked.length) {
      app.log.info({
        animeId: subtitleRequest.animeId,
        season: subtitleRequest.season,
        episode: subtitleRequest.episode,
        rejectedUnverified: ranked.length - episodeVerified.length,
      }, "Filtered anime subtitles without exact episode confirmation");
    }
    const subtitles: SubtitleResponseItem[] = episodeVerified
      .filter(item => item.downloadUrl && allowedDownloadUrl(item.downloadUrl))
      .map(item => ({
        id: `${item.provider}:${item.providerId}`,
        url: playerCompatibleUrl(item.format, item.downloadUrl!),
        lang: canonicalLanguage(item.language),
        // Nuvio uses this field as the visible track title in its subtitle picker.
        label: item.label,
      }));
    reply.header("Cache-Control", "no-store");
    return reply.send({ subtitles });
  };

  app.get<{ Params: SubtitleRouteParams }>("/subtitles/:type/:videoId.json", handleSubtitles);
  app.get<{ Params: SubtitleRouteParams }>("/subtitles/:type/:videoId/:extra.json", handleSubtitles);
  // Nuvio may append a raw metadata path segment containing an encoded release filename.
  // A wildcard route handles that path shape without depending on Fastify suffix parsing.
  app.get<{ Params: SubtitleRouteParams }>("/subtitles/:type/:videoId/*", handleSubtitles);

  // The format suffix is intentional: Nuvio's player infers ASS/SRT/VTT parsing
  // from the URL before it downloads the redirected provider file.
  app.get<{ Params: { filename: string }; Querystring: { url?: string } }>(
    "/subtitle-file/:filename",
    async (request, reply) => {
      const format = request.params.filename.split(".").pop()?.toLowerCase();
      if (!format || !["ass", "srt", "vtt"].includes(format)) return reply.code(400).send({ error: "Unsupported subtitle format" });
      const upstream = request.query.url ? allowedDownloadUrl(request.query.url) : undefined;
      if (!upstream) return reply.code(400).send({ error: "Unsupported subtitle download host" });
      reply.header("Cache-Control", "private, max-age=60");
      return reply.redirect(upstream.toString(), 302);
    },
  );
}
