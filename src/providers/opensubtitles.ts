import type { SubtitleCandidate, SubtitleRequest } from "../domain/subtitle.js";
import type { SubtitleProvider } from "./types.js";
import type { ProviderCredentials } from "./credentials.js";

const API = "https://api.opensubtitles.com/api/v1";

function extension(name?: string): "ass" | "srt" | "vtt" | undefined {
  const ext = name?.split(".").pop()?.toLowerCase();
  return ext === "ass" || ext === "srt" || ext === "vtt" ? ext : undefined;
}

function languageCode(value: string): string {
  const normalized = value.toLowerCase();
  if (normalized === "eng" || normalized === "english") return "en";
  return normalized;
}

function normalizeLanguage(value: string | undefined, fallback: string): string {
  const normalized = (value ?? fallback).toLowerCase();
  return normalized === "en" || normalized === "english" ? "eng" : normalized;
}

export class OpenSubtitlesProvider implements SubtitleProvider {
  readonly id = "opensubtitles";
  readonly supportsAnime = true;

  async search(input: SubtitleRequest, credentials: ProviderCredentials): Promise<SubtitleCandidate[]> {
    const apiKey = credentials.openSubtitlesApiKey;
    if (!apiKey) return [];

    const params: Record<string, string> = { languages: languageCode(input.language) };
    if (input.videoHash) params.moviehash = input.videoHash.toLowerCase();
    if (input.filename) params.query = input.filename.replace(/\.[^.]+$/, "").replace(/[._]/g, " ").toLowerCase();
    if (input.type === "series") {
      const match = input.filename?.match(/s(\d{1,2})e(\d{1,3})/i);
      if (match) {
        params.season_number = String(Number(match[1]));
        params.episode_number = String(Number(match[2]));
      }
    }

    const query = new URLSearchParams(
      Object.entries(params).sort(([a], [b]) => a.localeCompare(b)),
    );
    const response = await fetch(`${API}/subtitles?${query}`, {
      headers: {
        "Api-Key": apiKey,
        "User-Agent": "SmartSubtitlePlus v0.3.0",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) return [];
      throw new Error(`OpenSubtitles search failed: HTTP ${response.status}`);
    }

    const payload = await response.json() as {
      data?: Array<{ id?: string; attributes?: {
        language?: string; release?: string; moviehash_match?: boolean;
        files?: Array<{ file_id?: number; file_name?: string }>;
      } }>;
    };

    return (payload.data ?? []).flatMap((entry): SubtitleCandidate[] => {
      const attrs = entry.attributes;
      const file = attrs?.files?.[0];
      const format = extension(file?.file_name);
      if (!attrs || !file?.file_id || !format) return [];
      return [{
        provider: this.id,
        providerId: String(file.file_id),
        language: normalizeLanguage(attrs.language, input.language),
        format,
        releaseName: attrs.release,
        hashMatch: attrs.moviehash_match === true,
        completeness: "unknown",
        providerReliability: 0.8,
      }];
    });
  }
}
