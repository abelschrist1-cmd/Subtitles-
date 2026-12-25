import { describe, expect, it } from "vitest";
import { canonicalLanguage, rankCandidates } from "../src/intelligence/ranker.js";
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

  it("puts verified full dubtitles ahead of dialogue-only tracks for anime", () => {
    const candidates: SubtitleCandidate[] = [
      { provider: "subdl", providerId: "dialogue", language: "eng", format: "srt", episodeMatch: true, completeness: "dialogue", filenameMatch: 1, hashMatch: true },
      { provider: "subdl", providerId: "dubtitle", language: "eng", format: "ass", episodeMatch: true, completeness: "full-dubtitle", filenameMatch: .7 },
      { provider: "subdl", providerId: "ai", language: "eng", format: "srt", episodeMatch: true, completeness: "machine-dubtitle", hashMatch: true, filenameMatch: 1 },
    ];
    const ranked = rankCandidates(candidates, { ...request, isAnime: true });
    expect(ranked.map(item => item.providerId)).toEqual(["dubtitle", "dialogue", "ai"]);
    expect(ranked[0].label).toContain("Full Dubtitle");
    expect(ranked[2].label).toContain("AI Dubtitle");
  });

  it("keeps ordinary ranking behavior for non-anime requests", () => {
    const candidates: SubtitleCandidate[] = [
      { provider: "a", providerId: "dialogue", language: "eng", format: "srt", completeness: "dialogue" },
      { provider: "b", providerId: "dubtitle", language: "eng", format: "ass", completeness: "full-dubtitle" },
    ];
    expect(rankCandidates(candidates, request)[0].providerId).toBe("dubtitle");
  });

  it("normalizes ISO aliases and regional language tags", () => {
    expect(canonicalLanguage("en-US")).toBe("eng");
    expect(canonicalLanguage("ro")).toBe("ron");
    expect(rankCandidates([{ provider: "a", providerId: "1", language: "en", format: "ass" }], request)).toHaveLength(1);
  });

  it("rejects wrong-language and explicitly wrong-episode candidates", () => {
    const candidates: SubtitleCandidate[] = [
      { provider: "a", providerId: "1", language: "ron", format: "srt" },
      { provider: "b", providerId: "2", language: "eng", format: "ass", episodeMatch: false },
    ];
    expect(rankCandidates(candidates, request)).toHaveLength(0);
  });

  it("deduplicates the same subtitle file returned by multiple sources", () => {
    const candidates: SubtitleCandidate[] = [
      { provider: "subdl", providerId: "file-1", language: "eng", format: "ass", downloadUrl: "https://dl.subdl.com/files/one?token=first", providerReliability: .8 },
      { provider: "mirror", providerId: "mirror-1", language: "en", format: "ass", downloadUrl: "https://dl.subdl.com/files/one?token=first", providerReliability: .7 },
      { provider: "subdl", providerId: "file-2", language: "eng", format: "srt", downloadUrl: "https://dl.subdl.com/files/two" },
    ];
    const ranked = rankCandidates(candidates, request);
    expect(ranked).toHaveLength(2);
    expect(ranked[0].provider).toBe("subdl");
  });
  it("does not promote machine-translated files as verified anime dubtitles", () => {
    const candidates: SubtitleCandidate[] = [
      { provider: "subdl", providerId: "machine", language: "eng", format: "ass", completeness: "full-dubtitle", machineTranslated: true, hashMatch: true },
      { provider: "subdl", providerId: "human", language: "eng", format: "srt", completeness: "dialogue", episodeMatch: true },
    ];
    expect(rankCandidates(candidates, { ...request, isAnime: true })[0].providerId).toBe("human");
  });

});
