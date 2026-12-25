# Community subtitle discovery

Smart Subtitles treats community-contributed subtitle archives as first-class discovery sources while keeping source provenance honest.

## SubDL

SubDL's current developer API exposes the v2 filename-matching endpoint at `GET /api/v2/files/search`. Exact filename matching is the preferred path because it scopes TV results to the parsed episode and returns a match score. The title/IMDb subtitle search endpoint is the fallback when the client does not supply a filename. For season packs, request unpacked files and select the individual file matching the requested episode.

SubDL documents its searchable Subscene legacy archive and anime-friendly release matching. This gives Subtitles+ access to a substantial community-contributed back-catalog without scraping site pages.

## OpenSubtitles.com

Use the official REST API. Resolve candidate file IDs through the official download-link endpoint, but keep the number of link-generation calls bounded. Respect response rate-limit headers and temporary-link semantics.

## Fan-subtitle and dubtitle classification

- A recognized fansub release-group marker is evidence for a fan-made origin.
- A title/name explicitly marked as dubtitles or full dialogue + signs/songs can be classified as a full dubtitle.
- Explicit signs-and-songs labels map to the signs-and-songs class.
- Hearing-impaired metadata maps to SDH.
- Otherwise origin/completeness remains unknown; do not manufacture metadata.

This is intentionally conservative. A subtitle being hosted by a community archive does not prove that it is fan-made, official, or a full dubtitle.

## Efficiency and safety

- Prefer exact release filename matching over broad title searches.
- Keep provider calls parallel and bounded by timeouts.
- Limit result counts and reject unsupported formats.
- Validate direct download URLs against provider-owned HTTPS hosts.
- Do not retry rate-limited calls aggressively.
- Do not scrape unsupported archives or bypass access controls.
- Preserve source evidence so ranking and UI labels remain explainable.
