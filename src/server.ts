import Fastify from "fastify";
import cors from "@fastify/cors";
import { registerAddonRoutes } from "./routes/addon.js";
import { ProviderRegistry } from "./providers/registry.js";
import { AnimeResolver } from "./anime/resolver.js";
import { AniListAdapter } from "./anime/anilist-adapter.js";

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? "info" } });
const registry = new ProviderRegistry();
const animeResolver = new AnimeResolver([new AniListAdapter()]);

await app.register(cors, { origin: true });
app.get("/healthz", async () => ({ status: "ok", service: "smart-subtitle-plus", version: "0.2.0" }));
app.get("/debug/anime/parse", async request => {
  const query = request.query as { filename?: string };
  if (!query.filename) return { error: "filename query parameter is required" };
  const { parseAnimeRelease } = await import("./anime/release-parser.js");
  return parseAnimeRelease(query.filename);
});
app.post<{ Body: { title: string; filename?: string; season?: number; episode?: number; absoluteEpisode?: number; anilistId?: number; malId?: number } }>(
  "/debug/anime/resolve",
  async request => animeResolver.resolve(request.body),
);
await registerAddonRoutes(app, registry, animeResolver);

const port = Number(process.env.PORT ?? 10000);
const host = process.env.HOST ?? "0.0.0.0";
await app.listen({ port, host });
