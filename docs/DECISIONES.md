# Registro de decisiones

Formato: decisión · motivo · alternativa descartada.

## Entorno y alcance
1. **Node.js portable en `.tools/`** (v26.15.0 darwin-x64, SHA256 verificado contra nodejs.org) porque el Mac no tiene Node. Sin instalar nada en el sistema. Alternativa: que Daniel instale Node.
2. **Proyecto en `Parliamo/app/`**, listo para ser repositorio independiente. Los PDF no se tocan.
3. **Solo versión local (fase 1) activa.** Sync, backend y push **no existen** aún: Ajustes lo dice explícitamente y no ofrece botón de activación (honestidad funcional). La lógica pura de avisos (`lib/notify.ts`) está hecha y probada para reutilizarla en el Worker.

## Pedagogía y planificador
4. **Un día curricular por día natural.** Al completar el día N hoy, el día N+1 se asigna al día natural siguiente. Si hay tareas sin terminar, el curso no avanza y no se crean copias (clave estable `userId|d|franja|tipo`).
5. **Las franjas (09/12/15/18/21 h) no bloquean el estudio.** Solo ordenan la agenda y serán la base de los avisos. La siguiente tarea es la primera desbloqueada por orden (atrasadas primero). Tareas con prerrequisito en cadena (tarea i requiere i‑1), el día 1 requiere el diagnóstico.
6. **Reparto 15/15/20/20/20 min** (vocabulario, gramática, lectura guiada, lectura sin ayuda, repaso+escucha+oral) ≈ 17 % / 17 % / 22 % / 22 % / 22 %. Es una aproximación del 45 % lectura, 25 % vocabulario, 15 % gramática, 10 % escucha, 5 % oral; los textos de lectura ocupan además parte de las otras tareas. La duración mostrada se escala con los minutos diarios (30–120) y es orientativa.
7. **Umbral 80 %** solo en la lectura sin ayuda (evaluación de prerrequisito). Si falla: tarea `reinforce` (ejercicios distintos), luego reintento con **texto de reintento distinto**. Límite conocido: si se falla varias veces se repite ese mismo texto de reintento (pendiente: segundo texto de reintento por día).
8. **Repetición espaciada** exactamente como el PDF (fallo 10 min; difícil 1 día; bien 1 d y ×2; fácil 3 d y ×2,5; tope 180 d; enteros). Los intervalos vencen a las **06:00 locales** del día destino (para no depender de la hora del último repaso). Dominio = ≥3 aciertos en días distintos; el reconocimiento y la producción son tarjetas separadas (la producción se activa tras 2 aciertos de reconocimiento). «Difícil» cuenta como recuperación correcta para el dominio y la precisión.
9. **Los repasos vencidos van antes que lo nuevo** en el botón principal de Inicio.
10. **Reducción de palabras nuevas** si la precisión de las últimas 20 tarjetas <75 % (mín. 5 intentos): factor = precisión/0,75, entre 0,5 y 1, mínimo 10 palabras. Se recupera solo al mejorar (se recalcula al crear las tareas de cada día).
11. **Recuperación**: no se borra nada; se sugiere repartir los minutos atrasados con un máximo del 30 % extra del presupuesto diario por día.
12. **Opciones de las preguntas de lectura** están escritas con la correcta en primera posición en los JSON (por comodidad al redactar) y se **barajan de forma determinista** al cargar (semilla = id) para que la correcta no esté siempre en la misma posición. Preguntas de comprensión = opción múltiple (corrección determinista; el PDF permite respuestas españolas equivalentes en tareas abiertas, previstas para fase 3).
13. **Contenido**: textos 100 % originales o los aportados por el dossier; revisión de italiano hecha por Claude, **no por profesor nativo** (no se afirma). Pendiente: verificar frecuencias/licencias antes de afirmar rankings (no se afirma ninguno).

## Diseño y accesibilidad
14. **Terracota #B65D42 sobre crema = 4,08:1 (<4,5)**. Se usa solo como acento decorativo/bordes y para el contador; el texto de acento usa `#9A4A31` (5,56:1). Resto de combinaciones comprobadas: texto/crema 13,4; blanco/verde 7,6; muted/crema 5,1. Modo oscuro: texto 15,2; verde claro 8,6; muted 7,5.
15. **Correcto/incorrecto nunca solo con color**: icono + texto («Correcto»/«Incorrecto») + borde/subrayado ondulado.
16. **Rutas hash** (`#/curso`) y `base: './'` → válido en GitHub Pages bajo subruta y en localhost.
17. **Service worker propio** (sin plugin): precarga shell y assets hash, `BUILD_ID` por hash en build. Actualización: se descarga en segundo plano y se aplica con botón «Actualizar» (deshabilitado durante una sesión; el progreso ya está en IndexedDB). No cachea `/api/` ni peticiones con `Authorization`.
18. **Voz**: Web Speech API (síntesis it‑IT) con detección real de voz; si no hay voz italiana se muestra el texto como alternativa. Sin reconocimiento de voz (no evalúa acento). Grabación local opcional con MediaRecorder; micrófono denegado se gestiona.
19. **Importación**: valida estructura completa antes de tocar nada; confirmación explícita; reemplazo en una sola transacción (todo o nada).

## Pendiente de decidir con cuentas/secretos (fase 2)
- Cloudflare Workers + D1 + Cron + Web Push VAPID (cuotas por verificar en las páginas oficiales antes de desplegar). Autenticación personal con token de emparejamiento (hash en servidor, rotación). Sin facturación.
