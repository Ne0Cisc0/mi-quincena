import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fetchBcvRates } from "./src/lib/bcv.js";
import { fetchBinanceBalances } from "./src/lib/binance.js";
import { fetchBinanceP2PRate } from "./src/lib/binance-p2p.js";

function isLoopback(request) {
  const address = request.socket?.remoteAddress || "";
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function isLoopbackHost(request) {
  const host = String(request.headers.host || "").toLowerCase();
  const hostname = host.replace(/:\d+$/, "");
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

function isAllowedDevRequest(request) {
  if (!isLoopback(request) || !isLoopbackHost(request)) return false;
  const fetchSite = String(request.headers["sec-fetch-site"] || "").toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;
  const origin = String(request.headers.origin || "").toLowerCase();
  if (origin) {
    try {
      const parsed = new URL(origin);
      const hostname = parsed.hostname.toLowerCase();
      if (hostname !== "localhost" && hostname !== "127.0.0.1" && hostname !== "[::1]" && hostname !== "::1") return false;
    } catch {
      return false;
    }
  }
  return true;
}

function json(response, status, value) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(value));
}

function bcvRatesDevApi() {
  return {
    name: "mi-quincena-bcv-rates-dev-api",
    configureServer(server) {
      server.middlewares.use("/api/bcv-rates", async (request, response) => {
        if (!isAllowedDevRequest(request)) {
          json(response, 403, { error: "Solo disponible desde esta computadora." });
          return;
        }
        if (request.method !== "GET") {
          json(response, 405, { error: "Método no permitido." });
          return;
        }
        try {
          const rates = await fetchBcvRates();
          json(response, 200, rates);
        } catch (error) {
          console.error("[bcv-rates:dev]", error?.message || error);
          json(response, 503, { error: "No se pudieron obtener las tasas BCV en este momento." });
        }
      });
    },
  };
}

function binanceP2PRateDevApi() {
  return {
    name: "mi-quincena-binance-p2p-rate-dev-api",
    configureServer(server) {
      server.middlewares.use("/api/binance-p2p-rate", async (request, response) => {
        if (!isAllowedDevRequest(request)) {
          json(response, 403, { error: "La consulta P2P local solo se permite desde esta computadora." });
          return;
        }
        if (request.method !== "GET") {
          json(response, 405, { error: "Método no permitido." });
          return;
        }
        try {
          json(response, 200, await fetchBinanceP2PRate());
        } catch (error) {
          console.error("[binance-p2p:dev]", error?.message || error);
          json(response, 503, {
            error: "No se pudo actualizar la tasa P2P de Binance.",
            code: error?.code || "BINANCE_P2P_UNAVAILABLE",
          });
        }
      });
    },
  };
}

function binanceDevApi(env) {
  return {
    name: "mi-quincena-binance-readonly-dev-api",
    configureServer(server) {
      server.middlewares.use("/api/binance-balances", async (request, response) => {
        if (!isAllowedDevRequest(request)) {
          json(response, 403, { error: "La consulta local de Binance solo se permite desde esta computadora." });
          return;
        }
        if (request.method !== "GET") {
          json(response, 405, { error: "Método no permitido." });
          return;
        }
        try {
          const result = await fetchBinanceBalances({
            apiKey: env.BINANCE_API_KEY,
            apiSecret: env.BINANCE_API_SECRET,
          });
          json(response, 200, result);
        } catch (error) {
          console.error("[binance:dev]", error?.message || error);
          const notConfigured = error.code === "NOT_CONFIGURED";
          json(response, notConfigured ? 503 : 502, {
            error: notConfigured ? "Falta configurar la API de Binance en el servidor." : "No se pudo consultar Binance en este momento.",
            code: error.code || "BINANCE_ERROR",
          });
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), tailwindcss(), bcvRatesDevApi(), binanceP2PRateDevApi(), binanceDevApi(env)],
    server: {
      port: 5173,
      strictPort: true,
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            const normalized = id.replace(/\\/g, "/");
            if (normalized.includes("/node_modules/@supabase/")) return "supabase";
            if (normalized.includes("/node_modules/lucide-react/")) return "icons";
            if (
              normalized.includes("/node_modules/react/") ||
              normalized.includes("/node_modules/react-dom/") ||
              normalized.includes("/node_modules/scheduler/")
            ) return "react-vendor";
            return undefined;
          },
        },
      },
    },
  };
});
