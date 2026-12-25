export type SubtitleCompleteness = "full-dubtitle" | "signs-songs" | "dialogue" | "machine-dubtitle" | "sdh" | "forced" | "unknown";
export type DubtitleEvidence = "provider-tag" | "release-label" | "metadata" | "none";

export interface DubtitleSignals {
  completeness: SubtitleCompleteness;
  evidence: DubtitleEvidence;
  machineGenerated: boolean;
  machineTranslated: boolean;
}

export function classifyDubtitle(input: {
  names?: Array<string | undefined>;
  tags?: string[];
  comments?: Array<string | undefined>;
  hearingImpaired?: boolean;
  productionType?: number;
}): DubtitleSignals {
  const tags = (input.tags ?? []).map(tag => tag.trim().toLowerCase()).filter(Boolean);
  const metadata = [...(input.names ?? []), ...(input.comments ?? []), ...tags].filter(Boolean).join(" ").toLowerCase();
  const explicitTag = tags.some(tag => /\b(dubtitles?|full[ -]dialogue|complete[ -]dialogue)\b/.test(tag));
  const machineGenerated = /\b(?:ai|machine[ -]?generated|auto[ -]?generated)\s*dubtitles?\b|\bdubtitles?\s*\(\s*(?:ai|machine)\s*\)/i.test(metadata);
  const machineTranslated = input.productionType === 3 || /\bmachine[ -]?translated\b/i.test(metadata);

  if (machineGenerated) {
    return { completeness: "machine-dubtitle", evidence: explicitTag ? "provider-tag" : "release-label", machineGenerated: true, machineTranslated };
  }
  if (/\b(dubtitles?|full[ ._-]?dialogue|complete[ ._-]?dialogue|full[ ._-]?scene[ ._-]?(?:subtitles?|coverage))\b/i.test(metadata)) {
    return { completeness: "full-dubtitle", evidence: explicitTag ? "provider-tag" : "release-label", machineGenerated: false, machineTranslated };
  }
  if (/\bsigns?[ ._-]*(?:and|&|\+)[ ._-]*songs?\b|\bs\s*&\s*s\b|\bsongs?[ ._-]*only\b/i.test(metadata)) {
    return { completeness: "signs-songs", evidence: tags.length ? "provider-tag" : "release-label", machineGenerated: false, machineTranslated };
  }
  if (input.hearingImpaired || /\b(sdh|hearing[ ._-]*impaired|hi[ ._-]*subs?)\b/i.test(metadata)) {
    return { completeness: "sdh", evidence: tags.length ? "provider-tag" : "metadata", machineGenerated: false, machineTranslated };
  }
  if (/\bforced\b/i.test(metadata)) {
    return { completeness: "forced", evidence: tags.length ? "provider-tag" : "release-label", machineGenerated: false, machineTranslated };
  }
  if (/\bdialogue\b/i.test(metadata)) {
    return { completeness: "dialogue", evidence: tags.length ? "provider-tag" : "release-label", machineGenerated: false, machineTranslated };
  }
  return { completeness: "unknown", evidence: "none", machineGenerated: false, machineTranslated };
}

export function extractFansubGroup(value: string): string | undefined {
  const match = value.match(/\[\s*(SubsPlease|Erai[- ]?raws|EMBER|Judas|Commie|HorribleSubs|Anime Time|GJM|DameDesuYo|Vivid|CoalGirls|FFF|UTW|Kaleido[- ]?subs|LostYears|MTBB|Asenshi|Kametsu)\s*\]/i);
  return match?.[1];
}
