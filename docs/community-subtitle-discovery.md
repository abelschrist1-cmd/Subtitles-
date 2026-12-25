# Community subtitle discovery

Smart Subtitles treats community-contributed subtitle archives as first-class discovery sources while keeping source provenance honest. For anime, the target is a subtitle track that matches the English dub dialogue, not merely an English translation of the Japanese script.

## SubDL

SubDL v2's `GET /api/v2/files/search` endpoint is the first choice when Nuvio provides a release filename. It scopes TV results to the parsed episode and returns a release `match_score`. The engine unpacks season archives into individual episode files and carries episode metadata into candidate validation.

A generic exact-release hit is not enough for anime. If that hit contains only dialogue-only or signs-and-songs tracks, Smart Subtitles performs one bounded title/IMDb fallback through `GET /api/v2/subtitles/search` and merges the candidates. A credible, episode-safe, explicitly identified full dubtitle avoids the extra call. This balances precise release matching with the higher priority of finding a real dubtitle.

SubDL documents its searchable Subscene legacy archive, anime-friendly subtitle coverage and release-aware matching. This gives Subtitles+ access to a substantial community-contributed back-catalog without scraping site pages.

## OpenSubtitles.com

Use the official REST API. Resolve candidate file IDs through the official temporary download-link endpoint, but keep the number of link-generation calls bounded. Prefer IMDb, video hash, file size and exact season/episode metadata when available.

## Track completeness and dubtitle quality

- **Full dubtitle:** explicit provider tag, release label or metadata identifying a full-dialogue / dubtitle track.
- **Signs & songs:** an on-screen text and music track. Useful alongside English dub audio, but not a replacement for dialogue.
- **Dialogue:** a normal dialogue track; it may follow the Japanese script rather than the dub's wording.
- **AI dubtitle:** explicitly machine-generated dub transcript. Label as AI and rank as a last resort.
- **SDH / forced:** preserve their actual track purpose and labels.
- **Unknown:** do not manufacture a completeness claim when metadata is silent.

Machine-translated files are not treated as verified community dubtitles. A recognized fansub release-group marker is evidence for fan-made origin, but it does not prove that the subtitle is a dubtitle. A subtitle being hosted by a community archive does not prove that it is fan-made, official, or complete.

## Anime website patterns

The engine adopts useful player behaviors documented by anime services: multiple selectable tracks, clear distinction between full dialogue and signs-only tracks, and an explicitly marked AI transcript fallback. It does not scrape private site endpoints, copy their subtitle files, or depend on undocumented player internals.

## Nuvio delivery

Nuvio's addon protocol expects a subtitle response with `id`, `url`, `lang` and optional `label`. The label is used as the visible track title. Subtitle+ returns a format-suffixed HTTPS URL (`.ass`, `.srt` or `.vtt`) through a provider-host allowlisted redirect route so Nuvio can infer the correct parser even when a provider's signed URL has no extension.

## Efficiency and safety

- Prefer exact release filename matching over broad title searches.
- Broaden anime searches only when exact results lack a verified full dubtitle.
- Keep provider calls parallel and bounded by timeouts.
- Limit result counts and reject unsupported formats.
- Validate direct download URLs against provider-owned HTTPS hosts.
- Do not retry rate-limited calls aggressively.
- Do not scrape unsupported archives or bypass access controls.
- Preserve source evidence so ranking and UI labels remain explainable.
