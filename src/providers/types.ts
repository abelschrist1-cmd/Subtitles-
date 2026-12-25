import type { SubtitleCandidate, SubtitleRequest } from "../domain/subtitle.js";
import type { ProviderCredentials } from "./credentials.js";

export interface SubtitleProvider {
  readonly id: string;
  readonly supportsAnime: boolean;
  search(input: SubtitleRequest, credentials: ProviderCredentials): Promise<SubtitleCandidate[]>;
}
