# Subtitle+

**Subtitle+** is the product and website. **Subtitles+** is the installable addon for Nuvio and compatible clients. **Smart Subtitles** is the anime-first subtitle intelligence engine.

## Product architecture

- Anime-first release parsing and title resolution.
- AniList identity metadata, alternate titles, romanized/native aliases and in-memory caching.
- Season/episode and absolute-numbering reconciliation only when the mapping is supported.
- Dubtitle-first anime discovery with explicit completeness evidence and a conservative AI-transcript fallback.
- Subtitle discovery through documented provider APIs.
- Confidence ranking across exact release match, episode alignment, release group, subtitle completeness, format and provider reliability.
- Nuvio-compatible track labels and format-preserving subtitle URLs for ASS/SSA, SRT and WebVTT.
- Responsive Subtitle+ landing page with custom S+ vector identity, motion system and separated quick setup / preferences / advanced information.

## Subtitle+ 1.0.0 — Dubtitle-first

Anime is ranked by subtitle coverage before generic match score:

1. **Full dubtitle** — explicitly identified full-dialogue track intended for dubbed playback.
2. **Signs & songs** — useful companion track for on-screen text and music, but not mislabeled as full dialogue.
3. **Dialogue** — standard dialogue-only track.
4. **SDH / forced** — surfaced with their actual track type.
5. **AI dubtitle** — clearly marked and ranked as a last-resort transcript, never presented as a verified fan dubtitle.
6. **Unknown** — no completeness claim is made when metadata is silent.

The engine looks at provider tags, release names, comments and subtitle metadata. Recognized fansub release groups can provide provenance evidence, but a group name alone does not prove that a file is a dubtitle. Exact-release results are broadened once against the title/IMDb catalogue when an anime match only yields dialogue or signs-only tracks, allowing a fuller subtitle to be found without discarding the exact-release candidates.

## Provider discovery

### SubDL v2
The adapter searches the exact release first, reads unpacked episode files and release-match confidence, then broadens anime searches when the exact hit lacks a full dubtitle. SubDL documents a searchable Subscene legacy archive, anime-friendly subtitle coverage and release-aware matching. See [SubDL developer documentation](https://subdl.com/developers).

### OpenSubtitles.com
The adapter uses the modern REST API and resolves file IDs through the official temporary download-link endpoint. It uses IMDb IDs, hashes, file sizes and episode metadata where available. Release-name classification remains conservative.

## Nuvio integration

Nuvio uses the Stremio-compatible addon protocol for subtitle discovery. Its subtitle repository builds requests with a series video ID in the form `{imdbId}:{season}:{episode}`; when available, it adds `videoHash`, `videoSize` and `filename` in an extra **path segment**, not a normal query string. Subtitles+ supports both route forms and extracts the embedded episode identity before provider search.

Each returned subtitle includes the protocol's `id`, `url`, `lang` and `label` fields. Nuvio uses `label` as the visible track title in its subtitle picker. Subtitle+ gives the URL an explicit `.ass`, `.srt` or `.vtt` suffix through an allowlisted HTTPS redirect endpoint, so Nuvio can infer the correct parser even when a provider's signed download URL has no file extension.

Nuvio's player source also confirms that addon subtitle tracks are fetched concurrently, can be emitted as providers finish, and can be attached through its sidecar/libass paths. Subtitle+ does not need a private Nuvio API or app modification; it communicates through the supported addon protocol.

References:
- [Nuvio addon protocol](https://nuvio.tv/docs/addon-protocol)
- [Nuvio subtitle repository](https://github.com/NuvioMedia/NuvioTV/blob/dev/app/src/main/java/com/nuvio/tv/data/repository/SubtitleRepositoryImpl.kt)
- [Nuvio player sidecar subtitle implementation](https://github.com/NuvioMedia/NuvioTV/blob/dev/app/src/main/java/com/nuvio/tv/ui/screens/player/PlayerSidecarSubtitles.kt)
- [Re:Anime subtitle-track guidance](https://reanime.cz/guides/subtitles)

## Configuration and production boundaries

Provider credentials are read only from server-side environment variables:
- `SUBDL_API_KEY`
- `OPENSUBTITLES_API_KEY`
- `PUBLIC_BASE_URL` (defaults to the current Render addon URL)

No API key is returned to Nuvio or embedded in a subtitle URL. Provider searches run only when the corresponding server-side key is configured. Per-installation BYOK settings, authenticated configuration and encrypted persistent credential storage are still separate work; they are not claimed as complete in 1.0.0.

The website never stores or transmits API keys. PGS OCR/conversion and a full content-streaming download proxy are not part of this release. Community discovery uses documented provider APIs only; unsupported anime-site internals are not scraped or copied.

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
- Nuvio subtitle extras: `GET /subtitles/:type/:videoId/:extra.json`
- Format-preserving subtitle URL: `GET /subtitle-file/track.:format`

## Deployment

The static website and API are separate Render services. The current free API service may sleep during inactivity. No paid database is required for server-level provider credentials.
