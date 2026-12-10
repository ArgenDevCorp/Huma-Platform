# HUMA

Plataforma de RR.HH.: onboarding, legajos, nómina, clima laboral y analytics.

## Stack

TanStack Start (React 19, SSR) · Vite 7 · Tailwind 4 · shadcn/radix · Vitest · Bun.
Deploy en Cloudflare Workers (Nitro preset `cloudflare-module` + Wrangler).

## Desarrollo

```sh
bun install
bun run dev          # http://localhost:8080
bun run check        # typecheck + lint + tests
bun run format:check
bun run build        # genera .output/
```

Probar el build localmente:

```sh
bunx wrangler dev --config .output/server/wrangler.json
```

Variables locales: copiar `.dev.vars.example` a `.dev.vars`.

## Deploy

```sh
bun run deploy:staging
bun run deploy:production
```

## Documentación

- `docs/ANALISIS-Y-PLAN.md`: estado por módulo y plan de trabajo.
- `AGENTS.md`: convenciones del código.
- `docs/modules/`: documentación funcional y técnica por módulo (por ejemplo, [Selección](docs/modules/ats.md)).
