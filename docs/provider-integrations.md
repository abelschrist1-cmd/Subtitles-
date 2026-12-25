# Provider integrations and BYOK

Smart Subtitle+ uses a bring-your-own-key model. Each addon installation supplies its own provider API keys. Keys must never be embedded in the public addon manifest URL, returned to the media client, written to logs, or shared between installations.

## Credential handling

- Encrypt provider credentials at rest with AES-256-GCM.
- Use a unique random 96-bit IV for every encryption operation.
- Keep the 256-bit `CREDENTIAL_ENCRYPTION_KEY` only in the hosting platform's secret store.
- Store only the encrypted envelope in the installation record.
- Decrypt credentials only immediately before a provider request and discard the object afterwards.
- Do not expose keys in diagnostics, error messages, analytics, or request URLs.
- Production persistence must use PostgreSQL; an in-memory credential store is not an acceptable production fallback.

## Providers

### OpenSubtitles.com

Use the REST API at `https://api.opensubtitles.com/api/v1`, not the retired XML-RPC API. Requests require the user's API key in the `Api-Key` header and a Smart Subtitle+ `User-Agent`. Search should combine a video hash and filename where available, request English first, and respect response rate-limit headers and HTTP 429 responses. Downloading is a separate POST to `/download` using the selected `file_id`; the addon must proxy this operation server-side rather than expose the API key or assume a direct download URL.

### SubDL

Use the current v2 API at `https://api.subdl.com`. Authenticate with `Authorization: Bearer <user-key>`. Prefer `GET /api/v2/files/search` when a release filename is available because it returns release-aware candidates and a match score. For title/ID lookup use `GET /api/v2/subtitles/search`; use individual `unpack_files[]` entries when selecting a file from an archive. Never use a shared free key.

### Anime Subtitle Archival Initiative

The public Git repository organizes anime subtitles by AniDB title, release group, episode, and version, and includes attachments such as fonts. It is an archive, not a documented search API. Integration must use a supported GitHub access method, respect repository rate limits, preserve the release-group/official-vs-fan provenance, and honor the maintainers' removal process. Do not mirror or redistribute archive contents until permissions and applicable rights have been reviewed.

## Classification and validation

Provider labels are evidence, not proof. Only label a subtitle as official when the source explicitly identifies a licensed publisher/release. Fan-made status should preserve the uploader/release-group attribution. Inspect file contents rather than trusting extensions; preserve ASS styling and attachments; distinguish full dialogue, signs & songs, SDH/CC, forced, and unknown. Report renderer compatibility separately from file-format validity.
