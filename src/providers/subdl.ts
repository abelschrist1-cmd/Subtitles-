import type { SubtitleCandidate, SubtitleFormat, SubtitleRequest } from "../domain/subtitle.js";
import type { SubtitleProvider } from "./types.js";
import { classifyDubtitle, extractFansubGroup } from "../intelligence/dubtitle.js";
import { parseAnimeRelease } from "../anime/release-parser.js";
import type { ProviderCredentials } from "./credentials.js";

const API = "https://api.subdl.com/api/v2";
const EXACT_TIMEOUT_MS = 2_500;
const FALLBACK_TIMEOUT_MS = 4_000;
const MAX_RESULTS = 30;
const ALLOWED_DOWNLOAD_HOSTS = new Set(["dl.subdl.com", "subdl.com", "www.subdl.com"]);

type FileEntry = {
  file_n_id?: string;
  n_id?: string;
  name?: string;
  file_name?: string;
  release_name?: string;
  url?: string;
  language?: string;
  lang?: string;
  format?: string;
  match_score?: number;
  season?: number;
  episode?: number;
  hi?: boolean;
  origin?: string;
  uploader?: string;
  author?: string;
  comment?: string;
  tags?: string[];
  production_type?: number;
  releases?: string[];
  unpack_files?: FileEntry[];
};
type SearchPayload = {
  status?: boolean;
  error?: string;
  match?: { season?: number; episode?: number; full_season?: boolean; confidence?: string; degraded?: boolean };
  subtitles?: FileEntry[];
  files?: Array<{ file_name?: string; match?: SearchPayload["match"]; alternates?: FileEntry[]; subtitles?: FileEntry[] }>;
};

function normalizeLanguage(value: string | undefined, fallback: string): string {
  const language = (value ?? fallback).trim().toLowerCase();
  if (["en", "eng", "english"].includes(language)) return "eng";
  if (["ro", "ron", "rum", "romanian"].includes(language)) return "ron";
  if (["ja", "jpn", "japanese"].includes(language)) return "jpn";
  return language;
}
function languageParam(value: string): string {
  const normalized = normalizeLanguage(value, value);
  return normalized === "eng" ? "en" : normalized === "ron" ? "ro" : normalized === "jpn" ? "ja" : normalized;
}
function formatOf(...names: Array<string | undefined>): SubtitleFormat | undefined {
  for (const name of names) {
    const ext = name?.split(/[?#]/)[0].split(".").pop()?.toLowerCase();
    if (ext === "ass" || ext === "ssa") return "ass";
    if (ext === "srt") return "srt";
    if (ext === "vtt") return "vtt";
  }
  return undefined;
}
function safeDownloadUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, "https://dl.subdl.com");
    if (url.protocol !== "https:" || !ALLOWED_DOWNLOAD_HOSTS.has(url.hostname.toLowerCase())) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}
function score(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : undefined;
}
function episodeNumber(value: unknown): number | undefined {
  const parsed = typeof value === "number" ? value
    : typeof value === "string" && /^\d{1,4}$/.test(value) ? Number(value) : undefined;
  return parsed !== undefined && Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}
function seasonNumber(value: unknown): number | undefined {
  const parsed = typeof value === "number" ? value
    : typeof value === "string" && /^\d{1,2}$/.test(value) ? Number(value) : undefined;
  return parsed !== undefined && Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined;
}
function candidateFrom(entry: FileEntry, index: number, input: SubtitleRequest, match?: SearchPayload["match"], parentFileName?: string): SubtitleCandidate[] {
  const unpacked = entry.unpack_files?.length ? entry.unpack_files : [entry];
  return unpacked.slice(0, MAX_RESULTS).flatMap((file, fileIndex) => {
    const filename = file.file_name ?? file.name ?? entry.file_name ?? entry.name ?? entry.release_name ?? parentFileName;
    const url = safeDownloadUrl(file.url ?? entry.url);
    const format = formatOf(filename, file.format, entry.format, file.url, entry.file_name, entry.name);
    if (!url || !format) return [];
    const releaseName = file.release_name ?? entry.release_name ?? filename;
    const signals = classifyDubtitle({
      names: [filename, releaseName, entry.name, entry.release_name, file.name, file.release_name],
      tags: [...(entry.tags ?? []), ...(file.tags ?? [])],
      comments: [entry.comment, file.comment],
      hearingImpaired: file.hi === true || entry.hi === true,
      productionType: file.production_type ?? entry.production_type,
    });
    const group = extractFansubGroup(releaseName ?? "");
    const explicitOrigin = (file.origin ?? entry.origin ?? "").toLowerCase();
    const origin = explicitOrigin.includes("official") ? "official" : explicitOrigin.includes("fan") || explicitOrigin.includes("fansub") ? "fan-made" : group ? "fan-made" : undefined;
    const originEvidence = origin === "official" ? "Provider metadata marks this subtitle as official"
      : origin === "fan-made" && explicitOrigin ? "Provider metadata marks this subtitle as fan-made"
      : group ? `Recognized fansub release group: ${group}` : undefined;
    const parsedRelease = parseAnimeRelease(releaseName ?? filename ?? "");
    const candidateEpisode = episodeNumber(file.episode ?? entry.episode ?? match?.episode) ?? parsedRelease.episode;
    const candidateSeason = seasonNumber(file.season ?? entry.season ?? match?.season) ?? parsedRelease.season;
    const candidateAbsolute = parsedRelease.absoluteEpisode;
    // Season + episode is a compound identity. Matching only "episode 6"
    // is not enough to accept S02E06 when the request is S01E06.
    let episodeMatch: boolean | undefined;
    if (input.type === "series" && input.season !== undefined && input.episode !== undefined) {
      if (candidateSeason !== undefined && candidateEpisode !== undefined) {
        episodeMatch = input.season === candidateSeason && input.episode === candidateEpisode;
      } else if (candidateAbsolute !== undefined) {
        const mappedEpisode = input.episodeMap?.find(item =>
          item.season === input.season && item.episode === input.episode
        )?.absolute;
        if (mappedEpisode !== undefined) episodeMatch = mappedEpisode === candidateAbsolute;
        else if (input.absoluteEpisode !== undefined) episodeMatch = input.absoluteEpisode === candidateAbsolute;
      }
    } else if (input.type === "series" && input.absoluteEpisode !== undefined && candidateAbsolute !== undefined) {
      episodeMatch = input.absoluteEpisode === candidateAbsolute;
    } else if (input.type === "series" && input.episode !== undefined && candidateEpisode !== undefined) {
      episodeMatch = input.episode === candidateEpisode;
    }
    const matchConfidence = match?.confidence === "high" ? 0.94 : match?.confidence === "medium" ? 0.76 : match?.confidence === "low" ? 0.48 : undefined;
    return [{
      provider: "subdl",
      providerId: file.file_n_id ?? file.n_id ?? entry.n_id ?? `${index}:${fileIndex}`,
      language: normalizeLanguage(file.language ?? file.lang ?? entry.language ?? entry.lang, input.language),
      format,
      origin,
      originEvidence,
      dubtitleEvidence: signals.evidence,
      machineGenerated: signals.machineGenerated,
      machineTranslated: signals.machineTranslated,
      releaseName,
      releaseGroup: group,
      filenameMatch: score(file.match_score ?? entry.match_score),
      releaseMatch: matchConfidence,
      episodeMatch,
      completeness: signals.completeness,
      providerReliability: match?.degraded ? 0.68 : match?.confidence === "high" ? 0.92 : 0.84,
      downloadUrl: url,
    }];
  });
}

export class SubDLProvider implements SubtitleProvider {
  readonly id = "subdl";
  readonly supportsAnime = true;

  async search(input: SubtitleRequest, credentials: ProviderCredentials): Promise<SubtitleCandidate[]> {
    const apiKey = credentials.subdlApiKey;
    if (!apiKey) return [];
    const headers = { Authorization: `Bearer ${apiKey}`, Accept: "application/json" };
    let endpoint: URL;

    if (input.filename?.trim()) {
      endpoint = new URL(`${API}/files/search`);
      endpoint.searchParams.set("filename", input.filename.slice(0, 500));
      endpoint.searchParams.set("languages", languageParam(input.language));
      endpoint.searchParams.set("episode_scope", "exact");
      endpoint.searchParams.set("type", input.type === "movie" ? "movie" : "tv");
      endpoint.searchParams.set("subs_per_page", String(MAX_RESULTS));
    } else {
      endpoint = new URL(`${API}/subtitles/search`);
      endpoint.searchParams.set("languages", languageParam(input.language));
      endpoint.searchParams.set("unpack", "1");
      endpoint.searchParams.set("type", input.type === "movie" ? "movie" : "tv");
      if (input.season !== undefined) endpoint.searchParams.set("season", String(input.season));
      if (input.episode !== undefined) endpoint.searchParams.set("episode", String(input.episode));
      if (/^tt\d+$/i.test(input.videoId)) endpoint.searchParams.set("imdb_id", input.videoId);
      else if (input.title && input.title.trim().length >= 2) endpoint.searchParams.set("film_name", input.title.slice(0, 160));
      else return [];
    }

    const fetchPayload = async (url: URL, timeoutMs: number): Promise<SearchPayload | null> => {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (response.status === 401 || response.status === 403 || response.status === 404) return null;
      if (response.status === 429) throw new Error("SubDL rate limit reached");
      if (!response.ok) throw new Error(`SubDL v2 search failed: HTTP ${response.status}`);
      const payload = await response.json() as SearchPayload;
      if (payload.status === false) throw new Error(payload.error ?? "SubDL rejected the search");
      return payload;
    };
    const toCandidates = (payload: SearchPayload | null): SubtitleCandidate[] => {
      if (!payload) return [];
      const direct = (payload.subtitles ?? []).flatMap((entry, index) => candidateFrom(entry, index, input, payload.match));
      const batched = (payload.files ?? []).flatMap((file, fileIndex) =>
        [...(file.subtitles ?? []), ...(file.alternates ?? [])]
          .flatMap((entry, index) => candidateFrom(entry, index + fileIndex * MAX_RESULTS, input, file.match ?? payload.match, file.file_name))
      );
      return [...direct, ...batched];
    };

    // Reserve most of the provider deadline for title/alias discovery. A slow
    // exact filename/IMDb lookup must not consume the entire Nuvio request window.
    let payload: SearchPayload | null = null;
    try {
      payload = await fetchPayload(endpoint, EXACT_TIMEOUT_MS);
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      if (!timedOut) throw error;
    }
    const exactResults = toCandidates(payload);
    const isVerifiedFullDubtitle = (candidate: SubtitleCandidate): boolean =>
      candidate.completeness === "full-dubtitle" &&
      !candidate.machineGenerated && !candidate.machineTranslated &&
      candidate.episodeMatch !== false &&
      // For episodic anime, a full dubtitle is not "verified" until its exact
      // season/episode identity is confirmed by provider metadata or release name.
      (input.type !== "series" || input.season === undefined || input.episode === undefined || candidate.episodeMatch === true) &&
      (candidate.filenameMatch === undefined || candidate.filenameMatch >= 0.65);
    const hasVerifiedDubtitle = exactResults.some(isVerifiedFullDubtitle);
    // Anime requests broaden from the stable media ID to canonical and alternate
    // titles unless a credible human full-dubtitle is already available.
    // P2P sources frequently omit filename/hash hints. In that case the first
    // IMDb-ID lookup can legitimately return no rows even though SubDL has
    // subtitles indexed under the display title. Always try that title before
    // declaring the search empty; this also recovers filename searches that
    // produce no exact-release candidates.
    const shouldSearchMetadata = input.isAnime === true
      ? !hasVerifiedDubtitle
      : exactResults.length === 0 && Boolean(input.title?.trim());
    if (!shouldSearchMetadata) return exactResults.slice(0, MAX_RESULTS);

    const buildMetadataSearch = (title?: string): URL | undefined => {
      const search = new URL(`${API}/subtitles/search`);
      search.searchParams.set("languages", languageParam(input.language));
      search.searchParams.set("unpack", "1");
      search.searchParams.set("type", input.type === "movie" ? "movie" : "tv");
      if (input.season !== undefined) search.searchParams.set("season", String(input.season));
      if (input.episode !== undefined) search.searchParams.set("episode", String(input.episode));
      if (title && title.trim().length >= 2) search.searchParams.set("film_name", title.slice(0, 160));
      else if (/^tt\d+$/i.test(input.videoId)) search.searchParams.set("imdb_id", input.videoId);
      else return undefined;
      return search;
    };

    const titles = input.isAnime
      ? [...new Set([input.title, ...(input.animeAliases ?? [])].filter((value): value is string => Boolean(value?.trim())))]
          .slice(0, 3)
      : [];
    const searches = input.isAnime
      ? (titles.length ? titles.map(title => buildMetadataSearch(title)) : [buildMetadataSearch()])
          .filter((url): url is URL => Boolean(url))
      : [buildMetadataSearch(input.title)].filter((url): url is URL => Boolean(url));
    // Keep alias discovery bounded and parallel. Sequential 6.5s provider calls
    // can exceed the addon's request deadline before episode alternatives are tried.
    const fallbackPayloads = await Promise.all(searches.map(search => fetchPayload(search, FALLBACK_TIMEOUT_MS)));
    const fallbackResults = fallbackPayloads.flatMap(toCandidates);

    const combined = [...exactResults, ...fallbackResults];
    const unique = new Map<string, SubtitleCandidate>();
    for (const candidate of combined) {
      const key = `${candidate.providerId}:${candidate.downloadUrl ?? ""}`;
      if (!unique.has(key)) unique.set(key, candidate);
    }
    return [...unique.values()].slice(0, MAX_RESULTS);
  }
}
