// Config de Vite explícita (antes delegada en @lovable.dev/vite-tanstack-config).
// Build: TanStack Start (SSR) + Nitro con preset `cloudflare-module` → `.output/`,
// que se despliega con `wrangler deploy` usando `.output/server/wrangler.json`.
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

/**
 * `vite dev` runs server code in this Node/Bun process, not in workerd, so the Worker
 * secrets from `.dev.vars` must be copied into process.env (shell values win).
 */
function loadDevVars() {
  if (!existsSync(".dev.vars")) return;
  for (const line of readFileSync(".dev.vars", "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}

export default defineConfig(({ command }) => {
  if (command === "serve") loadDevVars();
  return {
    plugins: [
      tailwindcss(),
      tsConfigPaths({ projects: ["./tsconfig.json"] }),
      tanstackStart({
        // Entry propio del Worker: wrapper de errores SSR en src/server.ts.
        server: { entry: "server" },
        // Impide que código de servidor termine en el bundle del cliente.
        importProtection: {
          behavior: "error",
          client: { files: ["**/server/**"], specifiers: ["server-only"] },
        },
      }),
      ...(command === "build"
        ? [
            nitro({
              preset: "cloudflare-module",
              cloudflare: { nodeCompat: true, deployConfig: true },
              // B4 cron (design §7.2): one per-minute trigger that runs the dispatcher. The
              // handler must be an absolute path (Rollup cannot resolve "./src/..." here).
              experimental: { tasks: true },
              tasks: {
                "cron:tick": {
                  handler: fileURLToPath(
                    new URL("./src/server/cron/nitro-task.ts", import.meta.url),
                  ),
                },
              },
              scheduledTasks: { "* * * * *": ["cron:tick"] },
            }),
          ]
        : []),
      viteReact(),
    ],
    css: { transformer: "lightningcss" },
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
      dedupe: ["react", "react-dom", "@tanstack/react-query", "@tanstack/query-core"],
    },
    server: { host: "::", port: 8080 },
  };
});
