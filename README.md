# Laboratorio #5: API REST con Express, Swagger y DeepSeek

Proyecto académico de Programación Backend con arquitectura modular. Actualmente
incluye la configuración inicial y el CRUD de notas solicitado: creación,
listado, consulta y eliminación. La integración con DeepSeek sigue pendiente;
no se realizan llamadas externas desde la aplicación.

## Tecnologías y requisitos

- Node.js 20 o superior y npm; desarrollado y verificado con Node.js 24.
- JavaScript CommonJS, Express 5 y Zod.
- OpenAPI 3.0.0, swagger-jsdoc y swagger-ui-express.
- dotenv y SDK oficial openai, preparado para DeepSeek.
- nodemon para desarrollo; Git y GitHub para trabajo colaborativo.

`swagger-jsdoc` y `nodemon` están fijados en versiones exactas para evitar los
avisos de seguridad detectados al preparar el proyecto.

## Instalación y ejecución

Desde la raíz del proyecto:

```sh
npm install
```

Si `.env` todavía no existe, copiar `.env.example` a `.env`. Conservar cualquier
configuración local existente. La clave de DeepSeek puede permanecer vacía.

```sh
npm run dev
```

Para iniciar sin nodemon:

```sh
npm start
```

Servidor: <http://localhost:3000>. Swagger UI: <http://localhost:3000/api-docs>.
La raíz `/` responde 404 porque no tiene un endpoint implementado.

## Variables de entorno y seguridad

| Variable | Valor inicial | Propósito |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | Vacío | Clave que se agregará manualmente al habilitar IA. |
| `DEEPSEEK_MODEL` | `deepseek-chat` | Modelo previsto por la guía del laboratorio. |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | URL base de DeepSeek. |
| `PORT` | `3000` | Puerto HTTP local; por defecto 3000. |

El servicio DeepSeek conserva la configuración de la fase 1. Su cliente se
crea solo bajo demanda y no se utiliza en el CRUD. Antes de conectar IA se
confirmará la disponibilidad del modelo en la cuenta del profesor según la
[documentación oficial de DeepSeek](https://api-docs.deepseek.com/).
Si se cambia `PORT`, actualizar también el servidor documentado en
`src/config/swagger.js` cuando corresponda.

**Nunca versionar `.env` ni imprimir claves en logs, respuestas o documentación.**
`.gitignore` excluye `.env`, `.env.*` y `node_modules/`, y permite versionar
`.env.example` como plantilla sin secretos. La clave real se agregará manualmente
solo en el archivo local cuando corresponda. Los errores inesperados responden
con un mensaje genérico, sin stack traces ni variables de entorno.

## Modelo y almacenamiento

```json
{
  "id": 1,
  "titulo": "Introducción a REST",
  "contenido": "REST es un estilo de arquitectura."
}
```

Las notas se almacenan **en memoria**. Al reiniciar Node.js, incluso mediante
nodemon, se pierden todas las notas y la secuencia de IDs vuelve a empezar en 1.
Los IDs son incrementales, únicos dentro del proceso y no se reutilizan al
eliminar notas. Este comportamiento es intencional para el laboratorio.

## Endpoints implementados

| Método | Ruta | Respuesta exitosa | Errores |
| --- | --- | --- | --- |
| GET | `/api/notas` | 200, arreglo de notas o `[]` | 500 |
| GET | `/api/notas/:id` | 200, nota completa | 400, 404, 500 |
| POST | `/api/notas` | 201, nota creada con ID automático | 400, 500 |
| DELETE | `/api/notas/:id` | 204, sin body | 400, 404, 500 |

Las cuatro operaciones están documentadas mediante anotaciones `@openapi`,
agrupadas con el tag **Notas**, con schemas reutilizables `Nota`, `CrearNota` y
`Error`. Swagger conserva el título **API de Notas e IA**, versión **1.0.0**.
Los endpoints de IA y resumen aún no están implementados ni documentados.

## Ejemplos de peticiones

Listar las notas:

```sh
curl -i http://localhost:3000/api/notas
```

Crear una nota:

```sh
curl -i -X POST http://localhost:3000/api/notas \
  -H 'Content-Type: application/json' \
  -d '{"titulo":"Aprendiendo Express","contenido":"Express permite construir APIs REST."}'
```

La respuesta 201 contiene `id`, `titulo` y `contenido`. Usar el ID devuelto
inmediatamente en las siguientes peticiones; `1` es solo un ejemplo:

```sh
curl -i http://localhost:3000/api/notas/1
curl -i -X DELETE http://localhost:3000/api/notas/1
```

Eliminar devuelve 204 sin contenido. Consultar o eliminar una nota inexistente
devuelve 404:

```json
{
  "error": "Nota no encontrada"
}
```

## Validaciones y errores

El body de creación debe ser un objeto JSON con exactamente `titulo` y
`contenido`. No se permite enviar `id` ni otros campos adicionales.

- Ambos campos son strings obligatorios y se recortan con `trim()`.
- `titulo`: entre 1 y 100 caracteres después del recorte.
- `contenido`: entre 1 y 5000 caracteres después del recorte.
- Se rechazan cuerpos vacíos, faltantes, tipos incorrectos y textos solo con espacios.
- El ID de ruta se convierte a número y debe ser un entero positivo seguro.
- Un body inválido no almacena notas ni consume IDs.

Los errores conservan el campo `error`; la validación del body agrega
`detalles` con el campo y el motivo. Ejemplo ilustrativo de HTTP 400:

```json
{
  "error": "Datos de entrada inválidos.",
  "detalles": [
    {
      "campo": "titulo",
      "mensaje": "El título es obligatorio."
    }
  ]
}
```

Un ID inválido responde 400; un JSON malformado también responde 400. Los
errores inesperados responden 500 con `{"error":"Error interno"}`.
Express 5 propaga los errores de handlers síncronos y asíncronos al middleware
centralizado. El servicio utiliza `AppError` para las notas inexistentes.

## Organización

- `src/index.js`: carga dotenv e inicia el servidor.
- `src/app.js`: configura Express, routers, Swagger UI y middleware de errores.
- `src/config/swagger.js`: genera OpenAPI leyendo `src/routes/*.js`.
- `src/routes/notas.routes.js`: schemas Zod, validación de IDs, CRUD y Swagger.
- `src/routes/ia.routes.js`: router reservado para una fase posterior.
- `src/services/notas.service.js`: `listar`, `buscar`, `crear` y `eliminar` en memoria.
- `src/services/deepseek.service.js`: preparación de DeepSeek sin uso en esta fase.
- `src/middlewares/validar.js`: validación y transformación reutilizable con Zod.
- `src/middlewares/errorHandler.js`: respuestas de error centralizadas.
- `src/utils/errors.js`: clase `AppError` con código HTTP, mensaje y detalles opcionales.
- `test/notas.test.js`: pruebas HTTP con el ejecutor incluido en Node.js.

## Pruebas

```sh
npm test
npm audit
```

`npm test` inicia Express en un puerto local disponible y usa memoria nueva
en un proceso de prueba. No depende de un servidor en el puerto 3000 ni de
notas previas. Comprueba el CRUD, validaciones, errores, Swagger y la ausencia
de uso de DeepSeek. Usa los IDs devueltos por POST y cierra sus servidores
al terminar. No requiere frameworks adicionales ni una API key.

## Trabajo en pareja y próximos pasos

El profesor autorizó trabajar en una sola rama `main` desde la misma
computadora. Se mantiene un único repositorio para los dos integrantes.
La preparación de commits, revisiones y operaciones remotas se realizará
manualmente con las identidades reales de los integrantes.

Esta fase no crea ramas, commits, push, pull requests ni cambios de identidad
Git. Quedan pendientes la conexión de DeepSeek, las preguntas a IA y el resumen
de notas. Se implementarán únicamente cuando se solicite la siguiente fase.
