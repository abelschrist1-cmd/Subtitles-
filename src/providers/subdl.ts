import type { SubtitleCandidate, SubtitleFormat, SubtitleRequest } from "../domain/subtitle.js";
import type { SubtitleProvider } from "./types.js";
import { classifyDubtitle, extractFansubGroup } from "../intelligence/dubtitle.js";
import type { ProviderCredentials } from "./credentials.js";

const API = "https://api.subdl.com/api/v2";
const TIMEOUT_MS = 6_500;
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
function fansubEvidence(name: string): { group?: string; origin?: "fan-made"; evidence?: string } {
  const known = name.match(/\[\s*(SubsPlease|Erai[- ]?raws|EMBER|Judas|Commie|HorribleSubs|Anime Time|GJM|DameDesuYo|Vivid|CoalGirls|FFF|UTW|Kaleido[- ]? subs|LostYears)\s*\]/i);
  if (!known) return {};
  return { group: known[1], origin: "fan-made", evidence: `Recognized fansub release group: ${known[1]}` };
}
function completenessOf(name: string, entry: FileEntry): NonNullable<SubtitleCandidate["completeness"]> {
  const value = `${name} ${entry.name ?? ""} ${entry.release_name ?? ""}`.toLowerCase();
  if (/dubtitles?|full[ ._-]?(dialogue|subs|subtitles)|dialogue[ ._-]*\+[ ._-]*(signs|songs)/i.test(value)) return "full-dubtitle";
  if (/signs?[ ._-]*(and|&|\+)[ ._-]*songs?|s\s*&\s*s|songs?[ ._-]*only/i.test(value)) return "signs-songs";
  if (/\b(sdh|hi|hearing[ ._-]*impaired)\b/i.test(value) || entry.hi === true) return "sdh";
  if (/\bforced\b/i.test(value)) return "forced";
  if (/\bdialogue\b/i.test(value)) return "dialogue";
  return "unknown";
}
function score(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : undefined;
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
    const candidateEpisode = file.episode ?? entry.episode ?? match?.episode;
    const candidateSeason = file.season ?? entry.season ?? match?.season;
    const episodeMatch = typeof input.episode === "number" && typeof candidateEpisode === "number" ? input.episode === candidateEpisode : undefined;
    const seasonMatch = typeof input.season === "number" && typeof candidateSeason === "number" ? input.season === candidateSeason : undefined;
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
      episodeMatch: episodeMatch === false || seasonMatch === false ? false : episodeMatch === true ? true : undefined,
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

    const fetchPayload = async (url: URL): Promise<SearchPayload | null> => {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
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

    const payload = await fetchPayload(endpoint);
    const exactResults = toCandidates(payload);
    if (exactResults.length || !input.filename?.trim()) return exactResults.slice(0, MAX_RESULTS);

    // Exact release search is preferred. If it has no usable file, broaden once
    // to the title/IMDb catalogue rather than silently returning an empty row.
    const fallback = new URL(`${API}/subtitles/search`);
    fallback.searchParams.set("languages", languageParam(input.language));
    fallback.searchParams.set("unpack", "1");
    fallback.searchParams.set("type", input.type === "movie" ? "movie" : "tv");
    if (input.season !== undefined) fallback.searchParams.set("season", String(input.season));
    if (input.episode !== undefined) fallback.searchParams.set("episode", String(input.episode));
    if (/^tt\d+$/i.test(input.videoId)) fallback.searchParams.set("imdb_id", input.videoId);
    else if (input.title && input.title.trim().length >= 2) fallback.searchParams.set("film_name", input.title.slice(0, 160));
    else return [];
    return toCandidates(await fetchPayload(fallback)).slice(0, MAX_RESULTS);
  }
}
