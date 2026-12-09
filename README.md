# Parliamo!

Aprende a **leer italiano en 30 días** (interfaz en español). Sin vidas, publicidad ni pagos. Los datos se guardan en tu dispositivo (IndexedDB).

> **Estado:** fases 1 y 2 — días 1–14 completos con diagnóstico (evaluaciones en los días 7 y 14); sincronización y avisos push disponibles al vincular un servidor propio (opcional). Ver `../PROGRESS.md`.

## Comandos
Requiere Node 20+ (en este Mac hay uno portable en `../.tools/node`).

```bash
export PATH="/Users/danielmenayogarcia/Documents/Parliamo/.tools/node/bin:$PATH"   # solo en este Mac
npm install
npm run dev      # servidor local (http://localhost:5173)
npm test         # pruebas (Vitest)
npm run build    # tsc + build de producción en dist/
npm run preview  # sirve dist/ para probar la PWA
```

## Instalar en iPhone (Safari)
1. Abre la URL publicada con HTTPS en Safari. 2. Compartir → **Añadir a pantalla de inicio**. 3. Ábrela desde el icono.
En `localhost` el service worker solo se registra en el build de producción (`npm run preview`).

## Copia de seguridad
Ajustes → **Exportar** descarga un JSON; **Importar** lo valida, pide confirmación y reemplaza los datos del dispositivo.

## Publicar en GitHub Pages (requiere cuenta de Daniel)
1. Crear un repositorio **independiente** con el contenido de `app/` (sin secretos; `.gitignore` ya excluye `.env*`, `.dev.vars`).
2. Settings → Pages → Source: *GitHub Actions*. El workflow `.github/workflows/deploy.yml` ejecuta `npm ci`, `npm test`, `npm run build` y publica `dist/`. Usa `base: './'` y rutas hash, así que funciona bajo `/<repo>/`.
3. Tras publicar, probar rutas y recarga **en la URL publicada** (no solo localhost).

## Contenido
`src/content/raw/dNN.json` + validador (`npm test`). Cada día: 15–25 palabras, explicación, 2 lecturas guiadas, 1 inédita, 1 de reintento, ≥12 ejercicios de ≥5 tipos, refuerzo, frases orales. Revisión de italiano por Claude; **no** revisado por profesor nativo.

## Backend (fase 2) — Cloudflare Workers + D1 (plan gratuito)
Código en `worker/`. Cuotas oficiales verificadas el 2026-12-09: Workers Free 100 000 peticiones/día y 10 ms de CPU; 5 cron triggers por cuenta (usamos 1); D1 Free 5 M lecturas y 100 000 escrituras al día, 5 GB. En el plan gratuito no hay cobro por exceso: al llegar al límite las peticiones fallan y la app sigue funcionando en local. Fuentes: developers.cloudflare.com/workers/platform/pricing/ · /d1/platform/pricing/ · /workers/platform/limits/.

```bash
cd worker
npx wrangler login                                  # abre el navegador; tú aceptas
npx wrangler d1 create parliamo                     # copia el database_id a wrangler.toml
npx wrangler d1 migrations apply parliamo --remote
# Claves y token se generan en tu Mac (nunca por chat) y se guardan en ../.secrets (ignorado por git):
npx wrangler secret put VAPID_PRIVATE < ../../.secrets/vapid-private.txt
npx wrangler deploy
```
- **Token de emparejamiento:** de alta entropía; en el servidor solo está su hash SHA-256. Para rotarlo, genera uno nuevo y `UPDATE users SET token_hash=…`; las sesiones se revocan desde la app (Desvincular) o con `UPDATE sessions SET revoked=1`.
- **Sesiones:** 30 días, revocables. Límite de 8 intentos fallidos / 15 min por IP. CORS solo para `ALLOWED_ORIGIN` (y localhost en desarrollo).
- **Conflictos:** intentos append-only; tareas «hechas» monótonas; repasos por `updatedAt` más reciente; ajustes versionados (gana el servidor y se avisa).
- Pruebas del backend con SQL real (`node:sqlite`) en `worker/test/` — se ejecutan con `npm test` desde `app/`.
