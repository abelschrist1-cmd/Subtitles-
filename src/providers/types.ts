import type { SubtitleCandidate, SubtitleRequest } from "../domain/subtitle.js";
export interface SubtitleProvider {
  readonly id: string; readonly supportsAnime: boolean;
  search(input: SubtitleRequest): Promise<SubtitleCandidate[]>;
}
