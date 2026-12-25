import { describe, expect, it } from "vitest";
import { rankCandidates } from "../src/intelligence/ranker.js";
import type { SubtitleRequest, SubtitleCandidate } from "../src/domain/subtitle.js";
const request: SubtitleRequest = { type: "series", videoId: "tt123", language: "eng" };
describe("subtitle ranking", () => {
  it("ranks a hash-matched full dubtitle above a generic dialogue subtitle", () => {
    const candidates: SubtitleCandidate[] = [
      { provider: "a", providerId: "1", language: "eng", format: "ass", hashMatch: true, episodeMatch: true, completeness: "full-dubtitle", providerReliability: 1 },
      { provider: "b", providerId: "2", language: "eng", format: "srt", episodeMatch: true, completeness: "dialogue", providerReliability: 0.5 },
    ];
    expect(rankCandidates(candidates, request)[0].providerId).toBe("1");
  });
  it("rejects wrong-language and wrong-episode candidates", () => {
    const candidates: SubtitleCandidate[] = [
      { provider: "a", providerId: "1", language: "ron", format: "srt" },
      { provider: "b", providerId: "2", language: "eng", format: "ass", episodeMatch: false },
    ];
    expect(rankCandidates(candidates, request)).toHaveLength(0);
  });
});
