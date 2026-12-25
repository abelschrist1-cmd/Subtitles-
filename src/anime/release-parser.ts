import type { AnimeEpisodeKind, ParsedAnimeRelease } from "./types.js";

const VIDEO_EXTENSIONS = /\.(mkv|mp4|avi|mov|webm|m4v)$/i;

function classifyKind(value: string): AnimeEpisodeKind {
  if (/\b(movie|gekijouban|theatrical)\b/i.test(value)) return "movie";
  if (/\b(ova|oad)\b/i.test(value)) return "ova";
  if (/\b(special|\bsp\b|\bomake\b)\b/i.test(value)) return "special";
  return "unknown";
}

export function parseAnimeRelease(input: string): ParsedAnimeRelease {
  const raw = input.trim();
  let working = raw.replace(VIDEO_EXTENSIONS, "");
  const groupMatch = working.match(/^\[([^\]]{2,40})\]\s*/);
  const releaseGroup = groupMatch?.[1]?.trim();
  if (groupMatch) working = working.slice(groupMatch[0].length);

  const kind = classifyKind(working);
  let season: number | undefined;
  let episode: number | undefined;
  let absoluteEpisode: number | undefined;
  let version: number | undefined;
  let numbering: ParsedAnimeRelease["numbering"] = "unknown";
  let confidence = 0.25;

  const seasonPatterns: Array<{ regex: RegExp; confidence: number }> = [
    { regex: /\bS(\d{1,2})\s*[-_. ]?\s*E(\d{1,3})(?:v(\d+))?\b/i, confidence: 0.99 },
    { regex: /\b(\d{1,2})x(\d{1,3})(?:v(\d+))?\b/i, confidence: 0.98 },
    { regex: /\bseason\s*(\d{1,2})\s*(?:episode|ep)\s*(\d{1,3})\b/i, confidence: 0.98 },
    { regex: /\bS(\d{1,2})\s*[-_. ]+\s*(\d{1,3})\b/i, confidence: 0.91 },
    { regex: /\bseason\s*(\d{1,2})\s*[-_. ]+\s*(\d{1,3})\b/i, confidence: 0.91 },
  ];

  for (const pattern of seasonPatterns) {
    const match = working.match(pattern.regex);
    if (!match) continue;
    season = Number(match[1]);
    episode = Number(match[2]);
    version = match[3] ? Number(match[3]) : undefined;
    numbering = "season";
    confidence = pattern.confidence;
    working = working.replace(match[0], " ");
    break;
  }

  if (numbering === "unknown") {
    const absolutePatterns = [
      /\b(?:episode|ep)\s*[-_. ]?\s*(\d{1,3})(?:v(\d+))?\b/i,
      /\[(\d{1,3})\]/,
      /(?:^|[\s._-])#(\d{1,3})(?:v(\d+))?(?=$|[\s._-])/i,
      /(?:^|[\s._-])(\d{2,3})(?:v(\d+))?(?=$|[\s._-])/i,
    ];
    for (let index = 0; index < absolutePatterns.length; index++) {
      const regex = absolutePatterns[index];
      const match = working.match(regex);
      if (!match) continue;
      const number = Number(match[1]);
      if (number >= 1900 && number <= 2099) continue;
      if (number < 1 || number > 999) continue;
      absoluteEpisode = number;
      version = match[2] ? Number(match[2]) : undefined;
      numbering = "absolute";
      confidence = index === 0 ? 0.96 : index === 1 ? 0.93 : index === 2 ? 0.93 : 0.78;
      working = working.replace(match[0], " ");
      break;
    }
  }

  const title = working
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(1080p|720p|480p|2160p|web[- ]?dl|webrip|bluray|hdtv|x26[45]|h26[45]|hevc|aac|flac|10bit|8bit)\b/gi, " ")
    .replace(/[._]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s-]+|[\s-]+$/g, "")
    .trim();

  return { raw, title, season, episode, absoluteEpisode, kind, releaseGroup, version, confidence, numbering };
}
