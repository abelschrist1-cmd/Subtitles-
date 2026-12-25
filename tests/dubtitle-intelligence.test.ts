import { describe, expect, it } from "vitest";
import { classifyDubtitle, extractFansubGroup } from "../src/intelligence/dubtitle.js";

describe("anime dubtitle evidence", () => {
  it("recognizes explicitly tagged full dubtitles", () => {
    expect(classifyDubtitle({ tags: ["English", "Full Dubtitles"] })).toMatchObject({
      completeness: "full-dubtitle", evidence: "provider-tag", machineGenerated: false
    });
  });

  it("distinguishes signs-and-songs tracks from full dialogue", () => {
    expect(classifyDubtitle({ names: ["[Group] Anime - 06 (Signs & Songs).ass"] }).completeness).toBe("signs-songs");
  });

  it("demotes AI dubtitle transcripts to a clearly marked fallback", () => {
    expect(classifyDubtitle({ names: ["Anime.Episode.06.Dubtitle(AI).srt"] })).toMatchObject({
      completeness: "machine-dubtitle", machineGenerated: true
    });
  });

  it("does not invent dubtitle completeness when metadata is silent", () => {
    expect(classifyDubtitle({ names: ["Anime.Episode.06.1080p.WEB-DL.ass"] })).toMatchObject({
      completeness: "unknown", evidence: "none"
    });
  });

  it("recognizes fansub group provenance only from an explicit release label", () => {
    expect(extractFansubGroup("[SubsPlease] Anime - 06 [1080p].mkv")).toBe("SubsPlease");
    expect(extractFansubGroup("Anime Episode 06 1080p")).toBeUndefined();
  });
});
