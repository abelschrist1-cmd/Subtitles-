import type { RankedSubtitle, SubtitleCandidate, SubtitleRequest } from "../domain/subtitle.js";

export interface RankingWeights {
  hash: number; filename: number; episode: number; releaseGroup: number;
  completeness: number; format: number; reliability: number; origin: number; release: number;
}

export const defaultWeights: RankingWeights = {
  hash: 34, filename: 20, episode: 18, releaseGroup: 5,
  completeness: 10, format: 3, reliability: 4, origin: 1, release: 5,
};

const completenessValue: Record<NonNullable<SubtitleCandidate["completeness"]>, number> = {
  "full-dubtitle": 1, "signs-songs": .92, dialogue: .62, sdh: .4, forced: .18, unknown: .25,
};

const LANGUAGE_ALIASES: Record<string, string> = {
  en: "eng", english: "eng", eng: "eng",
  ro: "ron", rum: "ron", romanian: "ron", ron: "ron",
  ja: "jpn", japanese: "jpn", jpn: "jpn",
  zh: "zho", chi: "zho", chinese: "zho", zho: "zho",
  ko: "kor", korean: "kor", kor: "kor",
  fr: "fra", fre: "fra", french: "fra", fra: "fra",
  de: "deu", ger: "deu", german: "deu", deu: "deu",
  es: "spa", spanish: "spa", spa: "spa",
  pt: "por", portuguese: "por", por: "por",
  it: "ita", italian: "ita", ita: "ita",
  ru: "rus", russian: "rus", rus: "rus",
};

export function canonicalLanguage(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/_/g, "-");
  const base = normalized.split("-")[0];
  return LANGUAGE_ALIASES[normalized] ?? LANGUAGE_ALIASES[base] ?? normalized;
}

function clamp(value: number | undefined, fallback = 0): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value! : fallback));
}

function candidateKey(candidate: SubtitleCandidate): string {
  if (candidate.downloadUrl) {
    try {
      const url = new URL(candidate.downloadUrl);
      url.hash = "";
      url.search = "";
      return `url:${url.hostname.toLowerCase()}${url.pathname}`;
    } catch { /* fall through to provider identity */ }
  }
  return `id:${candidate.provider.toLowerCase()}:${candidate.providerId}`;
}

export function rankCandidate(
  candidate: SubtitleCandidate,
  request: SubtitleRequest,
  weights: RankingWeights = defaultWeights,
): RankedSubtitle | null {
  if (canonicalLanguage(candidate.language) !== canonicalLanguage(request.language) || candidate.episodeMatch === false) return null;

  let score = 0;
  if (candidate.hashMatch) score += weights.hash;
  score += weights.filename * clamp(candidate.filenameMatch);
  if (candidate.episodeMatch === true) score += weights.episode;
  if (candidate.releaseGroup) score += weights.releaseGroup;
  score += weights.completeness * completenessValue[candidate.completeness ?? "unknown"];
  if (candidate.format === "ass") score += weights.format;
  score += weights.reliability * clamp(candidate.providerReliability, .5);
  score += weights.origin * (candidate.origin === "fan-made" ? 1 : candidate.origin === "official" ? .65 : .35);
  score += weights.release * clamp(candidate.releaseMatch);

  const kind = candidate.completeness === "full-dubtitle" ? "Full Dubtitles"
    : candidate.completeness === "signs-songs" ? "Signs & Songs"
    : candidate.completeness === "sdh" ? "SDH"
    : candidate.completeness === "forced" ? "Forced" : "Subtitles";
  const source = candidate.origin === "fan-made" ? "Fan-made" : candidate.origin === "official" ? "Official" : "Community";
  const label = `${candidate.language} · ${kind} · ${source} · ${candidate.format.toUpperCase()}`;
  return { ...candidate, score: Math.round(score * 100) / 100, label };
}

export function rankCandidates(
  candidates: SubtitleCandidate[],
  request: SubtitleRequest,
  weights: RankingWeights = defaultWeights,
): RankedSubtitle[] {
  const bestByFile = new Map<string, RankedSubtitle>();
  for (const candidate of candidates) {
    const ranked = rankCandidate(candidate, request, weights);
    if (!ranked) continue;
    const key = candidateKey(candidate);
    const previous = bestByFile.get(key);
    if (!previous || ranked.score > previous.score) bestByFile.set(key, ranked);
  }
  return [...bestByFile.values()].sort((a, b) =>
    b.score - a.score
    || Number(Boolean(b.hashMatch)) - Number(Boolean(a.hashMatch))
    || Number(b.episodeMatch === true) - Number(a.episodeMatch === true)
    || clamp(b.filenameMatch) - clamp(a.filenameMatch)
    || a.provider.localeCompare(b.provider)
    || a.providerId.localeCompare(b.providerId)
  );
}
