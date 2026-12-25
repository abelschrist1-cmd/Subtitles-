import Fastify from "fastify";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import path from "node:path";
import { registerAddonRoutes } from "./routes/addon.js";
import { ProviderRegistry } from "./providers/registry.js";
import { OpenSubtitlesProvider } from "./providers/opensubtitles.js";
import { SubDLProvider } from "./providers/subdl.js";
import { AnimeResolver } from "./anime/resolver.js";
import { AniListAdapter } from "./anime/anilist-adapter.js";
import { ImdbTitleResolver } from "./anime/imdb-title-resolver.js";
import { parseAnimeRelease } from "./anime/release-parser.js";

const app = Fastify({
  logger: { level: process.env.LOG_LEVEL ?? "info" },
  bodyLimit: 64 * 1024,
});
const registry = new ProviderRegistry();
registry.register(new OpenSubtitlesProvider());
registry.register(new SubDLProvider());
const animeResolver = new AnimeResolver([new AniListAdapter()]);
const imdbTitleResolver = new ImdbTitleResolver();

await app.register(cors, { origin: true });
await app.register(fastifyStatic, {
  root: path.join(process.cwd(), "public"),
  prefix: "/",
});
app.get("/healthz", async () => ({ status: "ok", service: "smart-subtitles-engine", product: "Subtitle+", addon: "Subtitles+", version: "1.0.0" }));

// Diagnostics are intentionally development-only; resolving arbitrary titles
// can generate external metadata traffic and should not be exposed publicly.
if (process.env.NODE_ENV !== "production") {
  app.get("/debug/anime/parse", async request => {
    const query = request.query as { filename?: string };
    if (!query.filename) return { error: "filename query parameter is required" };
    return parseAnimeRelease(query.filename);
  });
  app.post<{ Body: { title: string; filename?: string; season?: number; episode?: number; absoluteEpisode?: number; anilistId?: number; malId?: number } }>(
    "/debug/anime/resolve",
    async request => animeResolver.resolve(request.body),
  );
}

await registerAddonRoutes(app, registry, animeResolver, imdbTitleResolver);
const port = Number(process.env.PORT ?? 10000);
const host = process.env.HOST ?? "0.0.0.0";
await app.listen({ port, host });
