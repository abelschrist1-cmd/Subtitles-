import type { AnimeEpisodeRequest, EpisodeResolution, ParsedAnimeRelease } from "./types.js";

export function resolveEpisodeNumbering(
  request: AnimeEpisodeRequest,
  parsed: ParsedAnimeRelease,
): EpisodeResolution {
  const requested = {
    season: request.season,
    episode: request.episode,
    absoluteEpisode: request.absoluteEpisode,
  };
  const found = {
    season: parsed.season,
    episode: parsed.episode,
    absoluteEpisode: parsed.absoluteEpisode,
  };

  if (request.kind && request.kind !== "unknown" && parsed.kind !== "unknown" && request.kind !== parsed.kind) {
    return { matched: false, confidence: 0, numbering: "unknown", requested, parsed: found, reason: "Content type mismatch (episode, OVA, special or movie)." };
  }

  if (request.absoluteEpisode !== undefined) {
    if (parsed.absoluteEpisode !== undefined) {
      const matched = request.absoluteEpisode === parsed.absoluteEpisode;
      return { matched, confidence: matched ? parsed.confidence : 0, numbering: "absolute", requested, parsed: found, reason: matched ? "Absolute episode numbers match." : "Absolute episode numbers differ." };
    }
    if (parsed.season !== undefined && parsed.episode !== undefined && request.episodeMap) {
      const mapping = request.episodeMap.find(item => item.season === parsed.season && item.episode === parsed.episode);
      const matched = mapping?.absolute === request.absoluteEpisode;
      return { matched: Boolean(matched), confidence: matched ? Math.min(parsed.confidence, 0.96) : 0, numbering: "mapped", requested, parsed: found, reason: matched ? "Matched through an explicit season-to-absolute episode map." : "Season numbering did not map to the requested absolute episode." };
    }
    return { matched: false, confidence: 0, numbering: "unknown", requested, parsed: found, reason: "Cannot compare season numbering with absolute numbering without an explicit episode map." };
  }

  if (request.season !== undefined && request.episode !== undefined) {
    if (parsed.season !== undefined && parsed.episode !== undefined) {
      const matched = request.season === parsed.season && request.episode === parsed.episode;
      return { matched, confidence: matched ? parsed.confidence : 0, numbering: "season", requested, parsed: found, reason: matched ? "Season and episode numbers match." : "Season or episode number differs." };
    }
    if (parsed.absoluteEpisode !== undefined && request.episodeMap) {
      const mapping = request.episodeMap.find(item => item.absolute === parsed.absoluteEpisode);
      const matched = mapping?.season === request.season && mapping.episode === request.episode;
      return { matched: Boolean(matched), confidence: matched ? Math.min(parsed.confidence, 0.96) : 0, numbering: "mapped", requested, parsed: found, reason: matched ? "Matched through an explicit absolute-to-season episode map." : "Absolute number did not map to the requested season episode." };
    }
    return { matched: false, confidence: 0, numbering: "unknown", requested, parsed: found, reason: "Cannot safely compare absolute numbering with season numbering without an explicit episode map." };
  }

  if (request.episode !== undefined && request.season === undefined && request.absoluteEpisode === undefined) {
    const candidateNumber = parsed.absoluteEpisode ?? parsed.episode;
    const matched = candidateNumber === request.episode;
    return { matched, confidence: matched ? parsed.confidence * 0.85 : 0, numbering: parsed.numbering, requested, parsed: found, reason: matched ? "Episode number matches, but the request did not specify a numbering system." : "Episode number differs." };
  }

  return { matched: false, confidence: 0, numbering: "unknown", requested, parsed: found, reason: "The request does not contain enough episode information to verify a match." };
}
