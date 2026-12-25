import type { RankedSubtitle, SubtitleCandidate, SubtitleRequest } from "../domain/subtitle.js";
export interface RankingWeights { hash:number; filename:number; episode:number; releaseGroup:number; completeness:number; format:number; reliability:number; origin:number; }
export const defaultWeights: RankingWeights = { hash:32, filename:23, episode:17, releaseGroup:8, completeness:10, format:4, reliability:4, origin:2 };
const completenessValue: Record<NonNullable<SubtitleCandidate["completeness"]>,number> = {
  "full-dubtitle":1,"signs-songs":.92,dialogue:.58,sdh:.42,forced:.2,unknown:.2,
};
export function rankCandidate(candidate:SubtitleCandidate,request:SubtitleRequest,weights:RankingWeights=defaultWeights):RankedSubtitle|null{
  if(candidate.language.toLowerCase()!==request.language.toLowerCase()||candidate.episodeMatch===false)return null;
  let score=0;
  if(candidate.hashMatch)score+=weights.hash;
  score+=weights.filename*Math.max(0,Math.min(1,candidate.filenameMatch??0));
  if(candidate.episodeMatch===true)score+=weights.episode;
  if(candidate.releaseGroup)score+=weights.releaseGroup;
  score+=weights.completeness*completenessValue[candidate.completeness??"unknown"];
  if(candidate.format==="ass")score+=weights.format;
  score+=weights.reliability*Math.max(0,Math.min(1,candidate.providerReliability??.5));
  if(candidate.origin==="fan-made")score+=weights.origin;
  const kind=candidate.completeness==="full-dubtitle"?"Full Dubtitles":candidate.completeness==="signs-songs"?"Signs & Songs":candidate.completeness==="sdh"?"SDH":candidate.completeness==="forced"?"Forced":"Subtitles";
  const source=candidate.origin==="fan-made"?"Fan-made":candidate.origin==="official"?"Official":"Community";
  const label=`${candidate.language} · ${kind} · ${source} · ${candidate.format.toUpperCase()}`;
  return {...candidate,score:Math.round(score*100)/100,label};
}
export function rankCandidates(candidates:SubtitleCandidate[],request:SubtitleRequest,weights:RankingWeights=defaultWeights):RankedSubtitle[]{
  return candidates.map(candidate=>rankCandidate(candidate,request,weights)).filter((candidate):candidate is RankedSubtitle=>candidate!==null).sort((a,b)=>b.score-a.score);
}
