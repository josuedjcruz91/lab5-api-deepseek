# Nexo · Laboratorio #5

Aplicación de notas y asistente de IA con React, Express 5, Swagger y DeepSeek.
Incluye los seis retos extra: conversaciones de varios turnos, streaming,
rate limit, estimación diaria de costo, persistencia Prisma + SQLite y pruebas
con Supertest. Se conserva CommonJS en el backend y el proyecto React/TypeScript
que se agregó en `../lab5-web`.

## Iniciar el proyecto

Recomendado: Node.js 24 y npm. Desde esta carpeta:

```sh
npm install
npm run dev
```

El backend se ejecuta directamente con Node.js, sin nodemon. Después de cambiar
el código, detenerlo con `Ctrl+C` y volver a ejecutar `npm run dev`. Mantener
una sola instancia del backend para evitar `EADDRINUSE` en el puerto 3000.

`postinstall` genera el cliente Prisma. `predev` y `prestart` aplican las
migraciones pendientes de forma idempotente antes de iniciar Express.
También pueden ejecutarse manualmente:

```sh
npm run db:generate
npm run db:deploy
npm start
```

En otra terminal, iniciar el frontend existente:

```sh
cd ../lab5-web
npm install
npm run dev
```

Abrir la URL que muestre Vite (normalmente <http://localhost:5173>).
Vite reenvía `/api` y `/api-docs` a `http://127.0.0.1:3000` sin exponer la
clave. Para otro puerto de backend, iniciar Vite con `API_PROXY_TARGET`.
La integración usa el mismo origen y no necesita habilitar CORS abierto.

Para servir la aplicación compilada directamente desde Express:

```sh
npm --prefix ../lab5-web run build
npm start
```

Abrir <http://localhost:3000>. Express sirve `../lab5-web/dist` si existe.
Swagger sigue en <http://localhost:3000/api-docs>.

## Variables y seguridad

Si no existe `.env`, copiar `.env.example`. Nunca sobrescribir la configuración
local existente. La clave se introduce exclusivamente en el `.env` del backend.
No utilizar variables `VITE_` para credenciales.

| Variable | Valor predeterminado | Uso |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | Vacío | Clave privada configurada manualmente. |
| `DEEPSEEK_MODEL` | `deepseek-chat` | Modelo del profesor; configurable sin cambiar código. |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | API compatible con el SDK openai. |
| `PORT` | `3000` | Puerto de Express. |
| `DATABASE_URL` | `file:./dev.db` | SQLite, ruta relativa a `prisma/schema.prisma`. |
| `IA_RATE_LIMIT_MAX` | `20` | Solicitudes de IA por IP cada 15 minutos. |
| `IA_USD_ENTRADA_MILLON` | `0.30` | Referencia USD por millón de tokens de entrada sin caché. |
| `IA_USD_SALIDA_MILLON` | `1.20` | Referencia USD por millón de tokens de salida. |
| `IA_USD_CACHE_MILLON` | `0.006` | Referencia USD por millón de tokens de entrada en caché. |

El cliente DeepSeek se crea bajo demanda y se reutiliza. Usa `max_tokens: 1024`,
timeout de 30 segundos, logs del SDK desactivados y cero reintentos automáticos.
Sin clave, las notas siguen funcionando y la IA responde 503. Las respuestas
HTTP no exponen errores internos, headers de autorización ni configuración
privada. `.env`, bases SQLite, datos de pruebas, dependencias y builds se ignoran.

Las conversaciones y estadísticas se aíslan con una cookie de sesión aleatoria
HttpOnly y SameSite=Strict. En producción requiere HTTPS porque la cookie usa
Secure. Perder la cookie impide acceder al historial de esa sesión. Las notas
son compartidas por este laboratorio local; esto no incorpora autenticación
ni acceso privado por usuario. No publicar la aplicación con una clave financiada
sin agregar el control de acceso apropiado. El rate limit de memoria es para
una instancia Node: al reiniciar se reinicia su contador.

## Interfaz

- **Mis notas**: crear, listar, buscar, cambiar vista y orden, leer, copiar y eliminar.
- **Resumir con IA**: solicita exactamente tres viñetas breves en español, sin
  introducciones, conclusiones ni información ajena al texto original. No cambia
  la nota ni guarda permanentemente el resumen.
- **Asistente IA**: conversaciones persistidas con historial, respuestas token a
  token y botón para detener la generación. Las sugerencias solo rellenan el
  campo; el usuario decide cuándo enviar y consumir tokens.
- **Uso y actividad**: consumo reportado por petición, totales del día y costo de
  referencia. Incluye estados de error y cancelación sin inventar consumo.
- Diseño adaptable a escritorio y móvil, formularios con etiquetas, estados
  vacíos, errores de conexión, confirmación de borrado y ventanas accesibles.

## API

| Método | Ruta | Éxito | Errores habituales |
| --- | --- | --- | --- |
| GET | `/api/notas` | 200, arreglo | 500 |
| GET | `/api/notas/:id` | 200, nota | 400, 404 |
| POST | `/api/notas` | 201, nota | 400 |
| DELETE | `/api/notas/:id` | 204 sin body | 400, 404 |
| POST | `/api/notas/:id/resumen` | 200, notaId y resumen | 400, 404, 429, 502, 503 |
| POST | `/api/ia/preguntar` | 200, respuesta y uso | 400, 429, 502, 503 |
| POST | `/api/ia/preguntar/stream` | 200, SSE | 400, 429, 502, 503 |
| GET | `/api/ia/conversaciones` | 200, hasta 50 recientes | 500 |
| POST | `/api/ia/conversaciones` | 201, conversación vacía | 400 |
| GET | `/api/ia/conversaciones/:id` | 200, historial propio | 400, 404 |
| DELETE | `/api/ia/conversaciones/:id` | 204 sin body | 400, 404, 409 |
| POST | `/api/ia/conversaciones/:id/mensajes/stream` | 200, SSE | 400, 404, 409, 429, 502, 503 |
| GET | `/api/ia/uso` | 200, estadística diaria propia | 500 |

Swagger documenta las 13 operaciones de negocio con schemas y ejemplos
ilustrativos; `GET /api-docs` sirve la interfaz. El botón **Try it out** permite
usar la API, y el navegador conserva la cookie de sesión. Las operaciones de IA
válidas pueden consumir créditos reales. Swagger muestra el cuerpo SSE como
texto; el frontend presenta los deltas en tiempo real.

Crear una nota:

```sh
curl -i http://localhost:3000/api/notas \
  -H 'Content-Type: application/json' \
  -d '{"titulo":"Una idea","contenido":"Un contenido para conservar y explorar."}'
```

Preguntar (consume créditos si la clave está configurada):

```sh
curl -i http://localhost:3000/api/ia/preguntar \
  -H 'Content-Type: application/json' \
  -d '{"pregunta":"¿Qué es una API REST?"}'
```

Para probar streaming sin historial, usar `curl -N` y la ruta
`/api/ia/preguntar/stream`. Las conversaciones requieren conservar la cookie
(`curl -c cookies.txt -b cookies.txt`); el frontend lo hace automáticamente.
No versionar archivos locales de cookies.

## Validación y persistencia

`titulo` y `contenido` son strings obligatorios, se recortan y admiten de 1 a
100 y de 1 a 5000 caracteres respectivamente. No se permite enviar IDs ni
campos adicionales. `pregunta` admite de 3 a 2000 caracteres tras `trim()`.
Los IDs de notas deben ser enteros positivos seguros; las conversaciones usan
UUID. La validación precede al proveedor. Una nota inexistente responde
`{"error":"Nota no encontrada"}` con 404. El body inválido responde 400 con
`error` y `detalles` por campo, sin reflejar valores sensibles.

Prisma sustituye el arreglo en memoria. Notas, conversaciones, mensajes y
registros de consumo sobreviven al reinicio en `prisma/dev.db`. La primera
migración está versionada; la base local no lo está. No se recuperan notas de
procesos anteriores que solo las tenían en memoria. Cada conversación envía
como contexto hasta los últimos diez turnos completos y 24000 caracteres.
Los turnos se guardan atómicamente al completarse; fallos y respuestas parciales
no se añaden al historial. Se rechazan turnos simultáneos en la misma conversación
con 409 para conservar el orden. Eliminar una conversación elimina sus mensajes.

## Streaming y límites

DeepSeek usa `chat.completions.create({ stream: true, stream_options:
{ include_usage: true }, ... })`, en lugar del método de Claude de la guía.
El backend envía eventos SSE `delta` con texto, `fin` con resultado y tokens,
o `error` con estado lógico si ya se enviaron headers. Los errores anteriores
al comienzo conservan el código HTTP. Cerrar o detener el stream cancela la
petición del proveedor; una cancelación puede tener consumo no reportado.

El limitador compartido `express-rate-limit` cubre preguntas normales,
streaming, mensajes y resúmenes: por defecto 20 solicitudes por IP en 15 minutos.
La respuesta de bloqueo es 429 `LIMITE_IA_ALCANZADO`, con `Retry-After`. Las
lecturas de notas, conversaciones y consumo no gastan ese límite. No se confía
automáticamente en `X-Forwarded-For`; configurar proxies solo para infraestructura
conocida al desplegar.

Errores de DeepSeek: 400/401 y otros fallos externos se mapean a 502; 429 y 503
conservan sus estados. El mensaje público es siempre `IA_NO_DISPONIBLE`.
Errores inesperados de aplicación responden 500 `Error interno`. Nunca se
reintentan automáticamente fallos de autenticación, saldo, cuota o conexión.

## Estimación de costo

Se registran los tokens reales de `usage.prompt_tokens` y
`usage.completion_tokens`, así como `prompt_cache_hit_tokens` cuando existe.
La estimación de una petición es:

```text
((entrada - cache) × tarifaEntrada + cache × tarifaCache
 + salida × tarifaSalida) / 1 000 000
```

Si el proveedor no desglosa caché, la estimación conservadora trata toda la
entrada como no almacenada en caché. Si no hay métricas válidas, se guardan
como `null`, no se inventa un costo y la UI identifica las solicitudes sin
métricas. La respuesta sin texto o sin consumo válido produce error controlado.
Cada registro conserva las tarifas utilizadas, por lo que un cambio futuro
no recalcula retroactivamente los intentos anteriores.

**Es una referencia configurable, no la factura de la cuenta.** Los valores
predeterminados corresponden a la referencia publicada para DeepSeek Flash en
horario pico, no se afirma que sean la tarifa de `deepseek-chat` ni de la cuenta
del profesor. Ajustarlos en `.env` según el modelo contratado y sus condiciones.
Fuente: [tarifas oficiales de DeepSeek](https://api-docs.deepseek.com/quick_start/pricing/).
El total usa el día de Costa Rica (UTC−6); los registros anteriores a esta
implementación no se reconstruyen ni se añaden como datos ficticios.

## Pruebas

```sh
npm test
npm audit
npm --prefix ../lab5-web run build
npm --prefix ../lab5-web run lint
npm --prefix ../lab5-web run test:e2e
```

Se conservan las comprobaciones anteriores del CRUD y de IA; se amplían las
expectativas de Swagger por los endpoints nuevos. `test/setup.cjs` crea una
SQLite aislada por proceso, deja la clave vacía y elimina la base al terminar.
Supertest comprueba múltiples turnos, acceso por sesión, SSE, métricas, costo,
limitación antes del proveedor y persistencia desde otro proceso. DeepSeek o
su cliente se simulan y se bloquea HTTP externo. No se consumen créditos.

Playwright comprueba el frontend en Chrome headless de escritorio y móvil,
con base aislada y clave vacía en el puerto 3131. El chat se intercepta con
fixtures explícitos y no representa una respuesta real. Puede requerir Google
Chrome instalado. Se cierran los servidores iniciados por las pruebas; no se
finalizan procesos ajenos. No se hacen llamadas reales repetidas para verificar
la interfaz.

## Organización y Git

- `src/config`: Prisma, OpenAPI y contexto de sesión.
- `src/routes`: notas, IA, conversaciones y documentación de los retos.
- `src/services`: notas, DeepSeek, conversaciones y registro de consumo.
- `src/middlewares`: sesión, validación, rate limit y errores.
- `prisma`: schema y migración SQLite.
- `test`: pruebas HTTP y configuración de bases aisladas.
- `../lab5-web/src`: frontend React, cliente HTTP y parser SSE.

Se trabaja sobre `main` según la autorización del profesor. No se crean ramas,
commits, push, identidades ni repositorios automáticamente. Los integrantes
revisan los cambios antes de registrar sus commits manualmente. No se inventan
nombres de integrantes ni evidencias de pruebas.
