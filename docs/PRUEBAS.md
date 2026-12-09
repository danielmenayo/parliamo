# Registro de pruebas de aceptación

Entorno de ejecución: Vitest 5 (Node 26, `fake-indexeddb`) + comprobación manual en el navegador integrado. `npm test` → 41 pruebas. Compilación: `tsc -b && vite build`.
Estados: **aprobado** · **fallido** · **pendiente** (requiere fase 2) · **pendiente de prueba física** (requiere a Daniel).

| ID | Descripción | Estado | Evidencia / limitación |
|---|---|---|---|
| P01 | Completar tarea, recargar, intento único | aprobado | `engine.test.ts` (reabre la BD, intento idempotente, tarea monótona). 2026-12-09 |
| P02 | Medianoche con tareas abiertas | aprobado | `core.test.ts` (las pendientes sobreviven; sin copias) |
| P03 | Generar dos veces el mismo día | aprobado | `core.test.ts` (IDs únicos, 0 nuevas en la 2.ª pasada) |
| P04 | Fallo de repaso vence en 10 min | aprobado | `core.test.ts` + `engine.test.ts` |
| P05 | 79 % → refuerzo; 80 % → desbloquea | aprobado | `core.test.ts`, `engine.test.ts` y recorrido real en navegador (refuerzo y reintento) |
| P06 | Normalización y e/è | aprobado | `core.test.ts` |
| P07 | Importar JSON inválido sin modificar datos | aprobado | `engine.test.ts` |
| P08 | Sincronizar dos dispositivos con operaciones repetidas | aprobado | `worker/test/api.test.ts` y `src/lib/sync.test.ts` (SQL real). 2026-12-09 |
| P09 | Rechazar acceso sin autorización | aprobado | tests + comprobación en producción con curl (401) |
| P10 | Cambios de hora marzo/octubre | aprobado | `core.test.ts`, `notify.test.ts` (29‑mar y 25‑oct‑2026) |
| P11 | Cron dos veces → un aviso por franja | aprobado (lógica) | `notify.test.ts` con almacén en memoria; falta repetirlo contra D1 en fase 2 |
| P12 | Sin pendientes no se avisa | aprobado (lógica) | `notify.test.ts` |
| C01 | Validador de contenido (IDs duplicados, refs, sin clave, opciones duplicadas, ciclos) | aprobado | `content.test.ts` |
| UI01 | Sin desbordamiento horizontal a 390 px en todas las rutas | aprobado | script en navegador integrado, 2026‑12‑09 |
| UI02 | Anchos 375/768/1440, teclado, foco, modo oscuro, movimiento reducido | parcial | ver PROGRESS.md |
| F01–F07 | Pruebas físicas iPhone/Safari (PWA, push, bloqueo, offline) | parcial | 2026-12-09, según Daniel: PWA instalada en iPhone, vinculada con el servidor y **recibe notificaciones** (aviso de prueba). **Sin verificar aún:** aviso real del cron a su franja con el teléfono bloqueado, pulsar el aviso y que abra la siguiente tarea, sincronización Mac↔iPhone, modo avión. |
