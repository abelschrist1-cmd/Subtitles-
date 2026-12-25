import { z } from "zod";
export const userPreferencesSchema = z.object({
  languages: z.array(z.string()).default(["eng"]),
  preferredFormats: z.array(z.enum(["ass", "srt", "vtt"])).default(["ass", "srt", "vtt"]),
  preferDubtitles: z.boolean().default(true), preferSignsAndSongs: z.boolean().default(true),
  autoSelect: z.boolean().default(false), showManualAlternatives: z.boolean().default(true),
  animeMode: z.enum(["auto", "on", "off"]).default("auto"),
});
export const advancedConfigSchema = z.object({
  providerTimeoutMs: z.number().int().min(500).max(9000).default(5000),
  maxCandidatesPerProvider: z.number().int().min(1).max(100).default(20),
  hashMatchWeight: z.number().min(0).max(100).default(35),
  filenameMatchWeight: z.number().min(0).max(100).default(20),
  episodeMatchWeight: z.number().min(0).max(100).default(15),
  releaseGroupWeight: z.number().min(0).max(100).default(10),
  completenessWeight: z.number().min(0).max(100).default(10),
  formatWeight: z.number().min(0).max(100).default(5),
  providerReliabilityWeight: z.number().min(0).max(100).default(5),
});
export type UserPreferences = z.infer<typeof userPreferencesSchema>;
export type AdvancedConfig = z.infer<typeof advancedConfigSchema>;
export const defaultPreferences = userPreferencesSchema.parse({});
export const defaultAdvancedConfig = advancedConfigSchema.parse({});
