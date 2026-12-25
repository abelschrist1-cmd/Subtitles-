import type { SubtitleCandidate, SubtitleRequest } from "../domain/subtitle.js";
import type { SubtitleProvider } from "./types.js";
import type { ProviderCredentials } from "./credentials.js";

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

interface SubDlFile {
  file_name?: string;
  url?: string;
  lang?: string;
  release_name?: string;
  match_score?: number;
  unpack_files?: Array<{ file_name?: string; url?: string; lang?: string }>;
}

export class SubDLProvider implements SubtitleProvider {
  readonly id = "subdl";
  readonly supportsAnime = true;

  async search(input: SubtitleRequest, credentials: ProviderCredentials): Promise<SubtitleCandidate[]> {
    const apiKey = credentials.subdlApiKey;
    if (!apiKey || !input.filename) return [];

    const params = new URLSearchParams({
      filename: input.filename,
      languages: languageCode(input.language),
      episode_scope: "exact",
    });
    if (input.type === "movie") params.set("type", "movie");
    else params.set("type", "tv");

    const response = await fetch(`https://api.subdl.com/api/v2/files/search?${params}`, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) return [];
      throw new Error(`SubDL search failed: HTTP ${response.status}`);
    }

    const payload = await response.json() as { subtitles?: SubDlFile[] };
    return (payload.subtitles ?? []).flatMap((entry, index): SubtitleCandidate[] => {
      const files = entry.unpack_files?.length ? entry.unpack_files : [entry];
      return files.flatMap((file, fileIndex): SubtitleCandidate[] => {
        const name = file.file_name ?? entry.file_name ?? entry.release_name;
        const format = extension(name);
        if (!format || !file.url) return [];
        const score = typeof entry.match_score === "number" ? entry.match_score : undefined;
        return [{
          provider: this.id,
          providerId: `${index}:${fileIndex}`,
          language: normalizeLanguage(file.lang ?? entry.lang, input.language),
          format,
          releaseName: entry.release_name ?? name,
          filenameMatch: score === undefined ? undefined : Math.max(0, Math.min(1, score)),
          completeness: "unknown",
          providerReliability: 0.82,
          downloadUrl: file.url,
        }];
      });
    });
  }
}
