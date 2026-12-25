const NOISE = new Set([
  "1080p", "720p", "480p", "2160p", "web", "webrip", "webdl", "bluray", "bdrip",
  "hdtv", "x264", "x265", "h264", "h265", "hevc", "aac", "flac", "10bit", "8bit",
  "dual", "audio", "eng", "jpn", "multi", "proper", "repack", "uncensored",
]);

export function normalizeAnimeTitle(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[’']/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function titleTokens(value: string): string[] {
  return normalizeAnimeTitle(value)
    .split(" ")
    .filter(token => token.length > 1 && !NOISE.has(token));
}

export function titleSimilarity(left: string, right: string): number {
  const a = normalizeAnimeTitle(left);
  const b = normalizeAnimeTitle(right);
  if (!a || !b) return 0;
  if (a === b) return 1;

  const at = new Set(titleTokens(a));
  const bt = new Set(titleTokens(b));
  if (!at.size || !bt.size) return 0;
  let intersection = 0;
  for (const token of at) if (bt.has(token)) intersection++;
  const dice = (2 * intersection) / (at.size + bt.size);
  const containment = Math.min(at.size, bt.size) / Math.max(at.size, bt.size);
  return Math.max(dice, intersection === Math.min(at.size, bt.size) ? containment * 0.94 : 0);
}

export function uniqueTitleVariants(values: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (!value) continue;
    const normalized = normalizeAnimeTitle(value);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(value.trim());
  }
  return result;
}
