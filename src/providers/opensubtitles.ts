import type { SubtitleCandidate, SubtitleRequest } from "../domain/subtitle.js";
import type { SubtitleProvider } from "./types.js";
import type { ProviderCredentials } from "./credentials.js";
import { classifyDubtitle, extractFansubGroup } from "../intelligence/dubtitle.js";
import { parseAnimeRelease } from "../anime/release-parser.js";

const API = "https://api.opensubtitles.com/api/v1";
const USER_AGENT = "SmartSubtitlesEngine v1.0.0";
const MAX_DOWNLOAD_LINKS_PER_SEARCH = 5;

function extension(name?: string): "ass" | "srt" | "vtt" | undefined {
  const ext = name?.split(".").pop()?.toLowerCase();
  return ext === "ass" || ext === "srt" || ext === "vtt" ? ext : undefined;
}

function languageCode(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (normalized === "eng" || normalized === "english") return "en";
  return normalized;
}

function normalizeLanguage(value: string | undefined, fallback: string): string {
  const normalized = (value ?? fallback).trim().toLowerCase();
  return normalized === "en" || normalized === "english" ? "eng" : normalized;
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

interface OpenSubtitlesFile {
  file_id?: number;
  file_name?: string;
}
interface OpenSubtitlesEntry {
  attributes?: {
    language?: string;
    release?: string;
    moviehash_match?: boolean;
    season_number?: number;
    episode_number?: number;
    feature_details?: { season_number?: number; episode_number?: number };
    files?: OpenSubtitlesFile[];
  };
}
interface DownloadResponse {
  link?: string;
  message?: string;
  remaining?: number;
}

export class OpenSubtitlesProvider implements SubtitleProvider {
  readonly id = "opensubtitles";
  readonly supportsAnime = true;

  async search(input: SubtitleRequest, credentials: ProviderCredentials): Promise<SubtitleCandidate[]> {
    const apiKey = credentials.openSubtitlesApiKey;
    if (!apiKey) return [];

    const params: Record<string, string> = { languages: languageCode(input.language) };
    if (input.videoHash) params.moviehash = input.videoHash.toLowerCase();
    if (input.videoSize) params.moviebytesize = String(input.videoSize);
    if (/^tt\d+$/i.test(input.videoId)) params.imdb_id = input.videoId;
    // Prefer the canonical AniList title over a source filename that may be
    // an alternate release spelling or contain misleading episode tokens.
    const parsedRequestRelease = input.filename ? parseAnimeRelease(input.filename) : undefined;
    const searchText = input.title || parsedRequestRelease?.title || input.filename?.replace(/\.[^.]+$/, "").replace(/[._]/g, " ");
    if (searchText?.trim()) params.query = searchText.trim().slice(0, 180);
    if (input.type === "series") {
      const match = input.filename?.match(/s(\d{1,2})[ ._-]*e(\d{1,3})|(?:^|\D)(\d{1,2})x(\d{1,3})(?:\D|$)/i);
      if (input.season !== undefined) params.season_number = String(input.season);
      else if (match) params.season_number = String(Number(match[1] ?? match[3]));
      if (input.episode !== undefined) params.episode_number = String(input.episode);
      else if (match) params.episode_number = String(Number(match[2] ?? match[4]));
    }

    const query = new URLSearchParams(Object.entries(params).sort(([a], [b]) => a.localeCompare(b)));
    const headers = {
      "Api-Key": apiKey,
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    };
    const response = await fetch(`${API}/subtitles?${query}`, {
      headers,
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) return [];
      throw new Error(`OpenSubtitles search failed: HTTP ${response.status}`);
    }

    const payload = await response.json() as { data?: OpenSubtitlesEntry[] };
    const entries = (payload.data ?? []).slice(0, MAX_DOWNLOAD_LINKS_PER_SEARCH);

    // Search results contain file IDs, not playable subtitle URLs. Resolve a
    // small bounded set through the official download endpoint before returning.
    return (await Promise.all(entries.map(async (entry: OpenSubtitlesEntry): Promise<SubtitleCandidate | null> => {
      const attrs = entry.attributes;
      const file = attrs?.files?.[0];
      const format = extension(file?.file_name);
      if (!attrs || !file?.file_id || !format) return null;

      const downloadResponse = await fetch(`${API}/download`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ file_id: file.file_id }),
        signal: AbortSignal.timeout(6500),
      });
      if (!downloadResponse.ok) {
        if (downloadResponse.status === 401 || downloadResponse.status === 403 || downloadResponse.status === 429) return null;
        throw new Error(`OpenSubtitles download-link request failed: HTTP ${downloadResponse.status}`);
      }
      const download = await downloadResponse.json() as DownloadResponse;
      if (!download.link || !/^https:\/\//i.test(download.link)) return null;

      const releaseName = attrs.release ?? file.file_name;
      const parsedCandidate = releaseName ? parseAnimeRelease(releaseName) : undefined;
      const candidateSeason = seasonNumber(attrs.feature_details?.season_number ?? attrs.season_number) ?? parsedCandidate?.season;
      const candidateEpisode = episodeNumber(attrs.feature_details?.episode_number ?? attrs.episode_number) ?? parsedCandidate?.episode;
      let episodeMatch: boolean | undefined;
      if (input.type === "series" && input.season !== undefined && input.episode !== undefined) {
        if (candidateSeason !== undefined && candidateEpisode !== undefined) {
          episodeMatch = input.season === candidateSeason && input.episode === candidateEpisode;
        } else if (parsedCandidate?.absoluteEpisode !== undefined) {
          const mappedEpisode = input.episodeMap?.find(item =>
            item.season === input.season && item.episode === input.episode
          )?.absolute;
          if (mappedEpisode !== undefined) episodeMatch = mappedEpisode === parsedCandidate.absoluteEpisode;
          else if (input.absoluteEpisode !== undefined) episodeMatch = input.absoluteEpisode === parsedCandidate.absoluteEpisode;
        }
      } else if (input.type === "series" && input.absoluteEpisode !== undefined && parsedCandidate?.absoluteEpisode !== undefined) {
        episodeMatch = input.absoluteEpisode === parsedCandidate.absoluteEpisode;
      } else if (input.type === "series" && input.episode !== undefined && input.season === undefined && candidateEpisode !== undefined) {
        episodeMatch = input.episode === candidateEpisode;
      }
      const signals = classifyDubtitle({ names: [releaseName] });
      const releaseGroup = extractFansubGroup(releaseName ?? "");
      return {
        provider: this.id,
        providerId: String(file.file_id),
        language: normalizeLanguage(attrs.language, input.language),
        format,
        releaseName,
        releaseGroup,
        origin: releaseGroup ? "fan-made" : undefined,
        originEvidence: releaseGroup ? `Recognized fansub release group: ${releaseGroup}` : undefined,
        dubtitleEvidence: signals.evidence,
        machineGenerated: signals.machineGenerated,
        machineTranslated: signals.machineTranslated,
        completeness: signals.completeness,
        hashMatch: attrs.moviehash_match === true,
        episodeMatch,
        providerReliability: 0.8,
        downloadUrl: download.link,
      };
    }))).filter((candidate): candidate is SubtitleCandidate => candidate !== null);
  }
}
