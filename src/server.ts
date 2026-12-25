import Fastify from "fastify";
import cors from "@fastify/cors";
import { registerAddonRoutes } from "./routes/addon.js";
import { ProviderRegistry } from "./providers/registry.js";

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? "info" } });
const registry = new ProviderRegistry();

await app.register(cors, { origin: true });
app.get("/healthz", async () => ({ status: "ok", service: "smart-subtitle-plus", version: "0.1.0" }));
await registerAddonRoutes(app, registry);

const port = Number(process.env.PORT ?? 10000);
const host = process.env.HOST ?? "0.0.0.0";
await app.listen({ port, host });
