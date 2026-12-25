import type { RankedSubtitle, SubtitleCandidate, SubtitleRequest } from "../domain/subtitle.js";

export interface RankingWeights {
  hash: number; filename: number; episode: number; releaseGroup: number;
  completeness: number; format: number; reliability: number; origin: number; release: number;
}

export const defaultWeights: RankingWeights = {
  hash: 30, filename: 20, episode: 20, releaseGroup: 5,
  completeness: 22, format: 3, reliability: 4, origin: 1, release: 5,
};

const completenessValue: Record<NonNullable<SubtitleCandidate["completeness"]>, number> = {
  "full-dubtitle": 1, "signs-songs": .88, dialogue: .68,
  "machine-dubtitle": .28, sdh: .42, forced: .18, unknown: .2,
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

const LANGUAGE_NAMES: Record<string, string> = {
  eng: "English", ron: "Romanian", jpn: "Japanese", zho: "Chinese",
  kor: "Korean", fra: "French", deu: "German", spa: "Spanish",
  por: "Portuguese", ita: "Italian", rus: "Russian",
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
      return `url:${url.toString()}`;
    } catch { /* fall through to provider identity */ }
  }
  return `id:${candidate.provider.toLowerCase()}:${candidate.providerId}`;
}

function animeCompletenessPriority(candidate: SubtitleCandidate): number {
  if (candidate.machineGenerated || candidate.machineTranslated) return 1;
  switch (candidate.completeness) {
    case "full-dubtitle": return 5;
    case "signs-songs": return 4;
    case "dialogue": return 3;
    case "sdh": return 2;
    case "machine-dubtitle": return 1;
    case "forced": return 0;
    default: return 0;
  }
}

function labelFor(candidate: SubtitleCandidate): string {
  const language = LANGUAGE_NAMES[canonicalLanguage(candidate.language)] ?? candidate.language.toUpperCase();
  const kind = candidate.completeness === "full-dubtitle" ? "Full Dubtitle"
    : candidate.completeness === "signs-songs" ? "Signs & Songs"
    : candidate.completeness === "machine-dubtitle" ? "AI Dubtitle · Fallback"
    : candidate.completeness === "sdh" ? "SDH"
    : candidate.completeness === "forced" ? "Forced"
    : candidate.completeness === "dialogue" ? "Dialogue"
    : "Subtitle";
  const source = candidate.origin === "fan-made" ? "Fan-made"
    : candidate.origin === "official" ? "Official" : "Source unverified";
  const format = candidate.format.toUpperCase();
  const machineTranslated = candidate.machineTranslated ? " · Machine translated" : "";
  return `${language} · ${kind} · ${source} · ${format}${machineTranslated}`;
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

  return { ...candidate, score: Math.round(score * 100) / 100, label: labelFor(candidate) };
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
    (request.isAnime ? animeCompletenessPriority(b) - animeCompletenessPriority(a) : 0)
    || b.score - a.score
    || Number(Boolean(b.hashMatch)) - Number(Boolean(a.hashMatch))
    || Number(b.episodeMatch === true) - Number(a.episodeMatch === true)
    || clamp(b.filenameMatch) - clamp(a.filenameMatch)
    || a.provider.localeCompare(b.provider)
    || a.providerId.localeCompare(b.providerId)
  );
}
