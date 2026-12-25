# Smart Subtitle+

Anime-first subtitle discovery for Nuvio and Stremio-compatible clients.

## Current foundation (0.2.0)

- Stremio-compatible addon manifest and subtitle endpoint.
- AniList GraphQL metadata adapter with in-memory TTL cache.
- Alias-aware title normalization and similarity scoring.
- Release filename parser for SxxEyy, 1x02, Season/Episode and absolute numbering.
- OVA, special and movie classification.
- Explicit season-to-absolute episode maps. The resolver refuses unsafe numbering conversions.
- Subtitle candidate ranking with language and episode rejection.
- Render Blueprint and Docker support.

## Development

```bash
npm install
cp .env.example .env
npm run dev
```

Health: `GET /healthz`

Manifest: `GET /manifest.json`

Filename parser: `GET /debug/anime/parse?filename=%5BSubsPlease%5D%20Frieren%20-%20S01E06%20%281080p%29.mkv`

Anime resolver: `POST /debug/anime/resolve` with JSON such as:

```json
{
  "title": "Frieren: Beyond Journey's End",
  "filename": "[SubsPlease] Sousou no Frieren - 06 (1080p).mkv",
  "absoluteEpisode": 6
}
```

Tests: `npm test`

## Important boundaries

AniList supplies anime identity, aliases, format and episode-count metadata. It does not provide a universal episode-by-episode crosswalk between every season numbering scheme and absolute numbering. Smart Subtitle+ therefore only converts between those systems when an explicit episode map is available; it will not silently guess.

No live subtitle provider is enabled yet. Provider integrations must be implemented against documented APIs and their licensing, rate limits and redistribution terms.


## BYOK and provider work (0.3.0 foundation)

- User-supplied OpenSubtitles and SubDL keys are the selected configuration model.
- AES-256-GCM credential encryption utility added; production use requires a secret `CREDENTIAL_ENCRYPTION_KEY`.
- OpenSubtitles REST and SubDL v2 search adapters added on the feature branch.
- Provider adapters receive per-installation credentials and do not read global provider keys.
- Provider documentation records current API endpoints, download behavior, rate-limit requirements, and community archive constraints.

The credential vault and provider adapters are foundation code only: they are not yet wired into persistent per-installation configuration, the addon settings page, or the subtitle download proxy. No provider is enabled in production by this change.
