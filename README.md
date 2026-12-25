# Subtitle+

**Subtitle+** is the product and website. **Subtitles+** is the installable addon for Nuvio and compatible clients. **Smart Subtitles** is the anime-first subtitle intelligence engine.

## Product architecture

- Anime-first release parsing and title resolution.
- AniList identity metadata, alternate titles, romanized/native aliases and in-memory caching.
- Season/episode and absolute-numbering reconciliation only when the mapping is supported.
- Subtitle discovery through documented provider APIs.
- Confidence ranking across exact release match, episode alignment, release group, subtitle completeness, format and provider reliability.
- Responsive Subtitle+ landing page with custom S+ vector identity, motion system and separated quick setup / preferences / advanced information.

## Current provider work

### SubDL v2
The adapter uses the documented v2 filename-search endpoint for exact release matching, with title/IMDb fallback when a filename is unavailable. It understands unpacked file entries, language aliases, match scores, episode metadata and direct file URLs. Download hosts are allowlisted. Recognized fansub release groups are marked as fan-made with explicit evidence; dubtitle completeness is only assigned when the returned metadata/name actually indicates it.

SubDL documents a searchable Subscene legacy archive, anime-friendly subtitle coverage and release-aware matching. See [SubDL developer documentation](https://subdl.com/developers).

### OpenSubtitles.com
The adapter uses the modern REST API and resolves file IDs through the official temporary download-link endpoint. The old OpenSubtitles.org XML-RPC API is not used.

## Important production boundaries

Provider adapters require per-installation BYOK credentials. The current public addon intentionally passes an empty credential object until secure installation identity, authenticated settings and encrypted credential persistence are completed. Therefore provider search is not yet enabled for public users.

The website never stores or transmits API keys. PGS OCR/conversion, a secure subtitle download proxy, persistent installation settings and full end-to-end provider delivery remain outstanding. Do not treat a visible provider card as a claim of live search availability.

Community archive access is through documented APIs only. Unsupported archives are not scraped. Fan-made origin and dubtitle completeness are inferred only when there is explicit metadata or recognizable release evidence; otherwise the engine retains an unknown classification.

## Development

```bash
npm install
cp .env.example .env
npm run dev
npm run typecheck
npm test
npm run build
```

- Health: `GET /healthz`
- Manifest: `GET /manifest.json`
- Addon subtitles: `GET /subtitles/:type/:videoId.json`

## Deployment

The static website and API are deployed as separate free Render services. The website is static and stays available; the free API may sleep during inactivity. No paid database is required for the current prototype.
