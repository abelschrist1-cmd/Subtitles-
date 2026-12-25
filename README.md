# Subtitle+

Subtitle+ is the website and product brand. Subtitles+ is the installable addon for Nuvio and Stremio-compatible clients. Smart Subtitles is the anime-first matching and subtitle intelligence engine.

## Current foundation (0.5.0)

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

AniList supplies anime identity, aliases, format and episode-count metadata. It does not provide a universal episode-by-episode crosswalk between every season numbering scheme and absolute numbering. Smart Subtitles therefore only converts between those systems when an explicit episode map is available; it will not silently guess.

No live subtitle provider is enabled yet. Provider integrations must be implemented against documented APIs and their licensing, rate limits and redistribution terms.


## BYOK and provider work (0.5.0 foundation)

- User-supplied OpenSubtitles and SubDL keys are the selected configuration model.
- AES-256-GCM credential encryption utility added; production use requires a secret `CREDENTIAL_ENCRYPTION_KEY`.
- OpenSubtitles REST and SubDL v2 search adapters added on the feature branch.
- Provider adapters receive per-installation credentials and do not read global provider keys.
- Provider documentation records current API endpoints, download behavior, rate-limit requirements, and community archive constraints.

The provider adapters are registered in the runtime and the OpenSubtitles adapter resolves file IDs through the official temporary-link endpoint. The addon currently passes an empty credential object by design, so both providers return no results until authenticated per-installation settings and encrypted credential persistence are implemented. The website settings panel remains preview-only. A secure download proxy and end-to-end provider tests are still required before enabling live provider results.


## Website

The responsive Subtitle+ website is deployed separately as a free static site. The Subtitles+ addon API is a separate free Render web service. Smart Subtitles powers anime recognition, episode resolution and candidate ranking.

- Landing page: `/`
- Static assets: `/styles.css`, `/app.js`
- Design: black, purple and violet visual system; responsive desktop/mobile layouts; scroll reveals; animated anime poster rail powered by AniList public metadata; feature, workflow, provider and settings sections.
- The settings panel is an interactive frontend preview. Provider key submission is intentionally not enabled until authenticated per-installation storage and the secure settings API are implemented. The preview does not save or transmit API keys.
- CI runs TypeScript typechecking, the production build and Vitest tests. The current hardened branch passed all three; the dependency install reported zero known vulnerabilities.

Run locally with `npm install && npm run dev`, then open `http://localhost:10000`.
