# Pendientes del usuario

## B10 A5 — Cadena de suministro

- En GitHub → Settings → Code security del repo: activar **Dependabot alerts** y **Dependabot
  security updates** (gratis). `.github/dependabot.yml` ya configura las actualizaciones
  semanales de `bun` y `github-actions`.
- Opcional: agregar el check "Secret scanning (gitleaks)" a los checks obligatorios de `main`.
- `bun audit` (bun 1.4.5) hoy reporta 79 vulnerabilidades (1 critical: `cross-spawn` vía
  eslint, solo Windows/dev; 40 high, p. ej. `ws` vía miniflare y `zod` < 4.6.6). No se corrió
  `bun audit fix` (cambia el lockfile; se deja para una tarea propia o para los PRs de Dependabot).
