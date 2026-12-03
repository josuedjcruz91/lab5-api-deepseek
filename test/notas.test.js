const assert = require('node:assert/strict');
const { once } = require('node:events');
const test = require('node:test');
const express = require('express');
const app = require('../src/app');
const swaggerSpec = require('../src/config/swagger');
const errorHandler = require('../src/middlewares/errorHandler');
const { AppError } = require('../src/utils/errors');
const deepseek = require('../src/services/deepseek.service');

async function iniciarServidor(aplicacion, t) {
  const server = aplicacion.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    server.closeAllConnections();
  }));
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

test('CRUD de notas: pruebas HTTP reales con servidor y SQLite aislados', async (t) => {
  const base = await iniciarServidor(app, t);
  const proveedor = t.mock.method(deepseek, 'preguntar', async () => {
    throw new Error('El CRUD no debe llamar a DeepSeek.');
  });
  const originalFetch = globalThis.fetch;
  let intentosExternos = 0;
  // Estas pruebas solo pueden enviar HTTP al equipo local.
  globalThis.fetch = (input, options) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== '127.0.0.1') {
      intentosExternos++;
      throw new Error('Las pruebas no permiten llamadas externas.');
    }
    return originalFetch(input, options);
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const solicitar = (method, ruta, body) => fetch(`${base}${ruta}`, {
    method,
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  const primeraEntrada = {
    titulo: 'Aprendiendo Express',
    contenido: 'Express permite construir APIs REST.',
  };
  const segundaEntrada = {
    titulo: 'Introducción a REST',
    contenido: 'REST es un estilo de arquitectura.',
  };
  let primera;
  let segunda;

  await t.test('01 GET lista inicial: 200 y []', async () => {
    const res = await solicitar('GET', '/api/notas');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), []);
  });
  await t.test('02 POST primera nota: 201 con ID generado', async () => {
    const res = await solicitar('POST', '/api/notas', primeraEntrada);
    assert.equal(res.status, 201);
    primera = await res.json();
    assert.ok(Number.isSafeInteger(primera.id) && primera.id > 0);
    assert.deepEqual(primera, { id: primera.id, ...primeraEntrada });
  });
  await t.test('03 POST segunda nota: 201 con otro ID incremental', async () => {
    const res = await solicitar('POST', '/api/notas', segundaEntrada);
    assert.equal(res.status, 201);
    segunda = await res.json();
    assert.deepEqual(segunda, { id: primera.id + 1, ...segundaEntrada });
  });
  await t.test('04 GET lista: 200 con ambas notas', async () => {
    const res = await solicitar('GET', '/api/notas');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), [primera, segunda]);
  });
  await t.test('05 GET primera nota por ID devuelto: 200', async () => {
    const res = await solicitar('GET', `/api/notas/${primera.id}`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), primera);
  });
  await t.test('06 GET nota inexistente: 404', async () => {
    const res = await solicitar('GET', '/api/notas/99');
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Nota no encontrada' });
  });
  for (const [nombre, body, campo] of [
    ['07 POST body vacío', {}, 'titulo'],
    ['08 POST título vacío', { ...primeraEntrada, titulo: '' }, 'titulo'],
    ['09 POST contenido con espacios', { ...primeraEntrada, contenido: '   ' }, 'contenido'],
  ]) {
    await t.test(`${nombre}: 400 con detalles del campo`, async () => {
      const res = await solicitar('POST', '/api/notas', body);
      assert.equal(res.status, 400);
      const error = await res.json();
      assert.equal(error.error, 'Datos de entrada inválidos.');
      assert.ok(error.detalles.some((detalle) => detalle.campo === campo && detalle.mensaje));
    });
  }
  await t.test('10 GET ID abc: 400', async () => {
    const res = await solicitar('GET', '/api/notas/abc');
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'El ID debe ser un entero positivo seguro.' });
  });
  await t.test('11 DELETE segunda nota: 204 sin body', async () => {
    const res = await solicitar('DELETE', `/api/notas/${segunda.id}`);
    assert.equal(res.status, 204);
    assert.equal(await res.text(), '');
    assert.equal(res.headers.get('content-type'), null);
  });
  await t.test('12 GET nota eliminada: 404', async () => {
    const res = await solicitar('GET', `/api/notas/${segunda.id}`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Nota no encontrada' });
  });
  await t.test('13 Swagger UI: 301 hacia /api-docs/ y 200 con sus recursos', async () => {
    const redirect = await fetch(`${base}/api-docs`, { redirect: 'manual' });
    assert.equal(redirect.status, 301);
    assert.equal(redirect.headers.get('location'), '/api-docs/');
    const docs = await fetch(`${base}/api-docs`);
    assert.equal(docs.status, 200);
    assert.match(docs.headers.get('content-type'), /text\/html/);
    assert.match(await docs.text(), /Swagger UI/);
    for (const archivo of ['swagger-ui.css', 'swagger-ui-bundle.js']) {
      const res = await fetch(`${base}/api-docs/${archivo}`);
      assert.equal(res.status, 200);
      assert.ok((await res.text()).length > 0);
    }
  });
  await t.test('14 Swagger conserva el CRUD y documenta las operaciones adicionales', async () => {
    const res = await fetch(`${base}/api-docs/swagger-ui-init.js`);
    assert.equal(res.status, 200);
    const script = await res.text();
    assert.match(script, /"openapi": "3.0.0"/);
    for (const ruta of ['/api/notas', '/api/notas/{id}']) {
      assert.ok(script.includes(`"${ruta}"`));
    }
    assert.deepEqual(Object.keys(swaggerSpec.paths).sort(), [
      '/api/ia/conversaciones', '/api/ia/conversaciones/{id}',
      '/api/ia/conversaciones/{id}/mensajes/stream', '/api/ia/preguntar',
      '/api/ia/preguntar/stream', '/api/ia/uso', '/api/notas', '/api/notas/{id}', '/api/notas/{id}/resumen',
    ]);
    assert.deepEqual(Object.keys(swaggerSpec.paths['/api/notas']).sort(), ['get', 'post']);
    assert.deepEqual(Object.keys(swaggerSpec.paths['/api/notas/{id}']).sort(), ['delete', 'get']);
    for (const nombre of ['CrearNota', 'Error', 'Nota']) {
      assert.ok(swaggerSpec.components.schemas[nombre]);
    }
    for (const ruta of ['/api/notas', '/api/notas/{id}']) {
      const operaciones = swaggerSpec.paths[ruta];
      for (const [metodo, operacion] of Object.entries(operaciones)) {
        assert.deepEqual(operacion.tags, ['Notas']);
        const esperados = metodo === 'post' ? ['201', '400', '500']
          : ruta.includes('{id}') ? [metodo === 'delete' ? '204' : '200', '400', '404', '500']
            : ['200', '500'];
        assert.deepEqual(Object.keys(operacion.responses).sort(), esperados.sort());
      }
    }
    assert.equal(swaggerSpec.paths['/api/notas/{id}'].delete.responses['204'].content, undefined);
  });
  await t.test('15 DeepSeek sin utilizar y sin llamadas externas', () => {
    assert.equal(proveedor.mock.callCount(), 0);
    assert.equal(intentosExternos, 0);
  });
  await t.test('Validación completa: faltantes, tipos, espacios, límites e ID del cliente', async () => {
    const antes = await (await solicitar('GET', '/api/notas')).json();
    const invalidos = [
      { contenido: 'Contenido' },
      { titulo: 'Título' },
      { ...primeraEntrada, titulo: 123 },
      { ...primeraEntrada, contenido: false },
      { ...primeraEntrada, titulo: null },
      { ...primeraEntrada, contenido: [] },
      { ...primeraEntrada, titulo: '   ' },
      { ...primeraEntrada, contenido: '' },
      { ...primeraEntrada, titulo: 'a'.repeat(101) },
      { ...primeraEntrada, contenido: 'a'.repeat(5001) },
      { ...primeraEntrada, id: 123 },
      { ...primeraEntrada, usuario: 'No permitido' },
      [],
    ];
    for (const body of invalidos) {
      const res = await solicitar('POST', '/api/notas', body);
      assert.equal(res.status, 400);
      const error = await res.json();
      assert.equal(error.error, 'Datos de entrada inválidos.');
      assert.ok(error.detalles.length > 0);
      assert.deepEqual(Object.keys(error).sort(), ['detalles', 'error']);
    }
    const sinBody = await solicitar('POST', '/api/notas');
    assert.equal(sinBody.status, 400);
    assert.ok((await sinBody.json()).detalles.length > 0);
    assert.deepEqual(await (await solicitar('GET', '/api/notas')).json(), antes);
  });
  await t.test('GET y DELETE rechazan IDs cero, negativos, decimales, inseguros y no numéricos', async () => {
    const antes = await (await solicitar('GET', '/api/notas')).json();
    for (const metodo of ['GET', 'DELETE']) {
      for (const id of ['0', '-1', '1.5', '9007199254740992', 'Infinity', 'NaN', '1abc']) {
        const res = await solicitar(metodo, `/api/notas/${id}`);
        assert.equal(res.status, 400);
        assert.deepEqual(await res.json(), { error: 'El ID debe ser un entero positivo seguro.' });
      }
    }
    assert.deepEqual(await (await solicitar('GET', '/api/notas')).json(), antes);
  });
  await t.test('DELETE inexistente o repetido devuelve 404 sin borrar otras notas', async () => {
    for (const id of [99, segunda.id]) {
      const res = await solicitar('DELETE', `/api/notas/${id}`);
      assert.equal(res.status, 404);
      assert.deepEqual(await res.json(), { error: 'Nota no encontrada' });
    }
    assert.deepEqual(await (await solicitar('GET', '/api/notas')).json(), [primera]);
  });
  await t.test('Recorte de espacios, límites inclusivos e IDs sin reutilización ni saltos por errores', async () => {
    const res = await solicitar('POST', '/api/notas', {
      titulo: `  ${'a'.repeat(100)}  `,
      contenido: `  ${'b'.repeat(5000)}  `,
    });
    assert.equal(res.status, 201);
    const nota = await res.json();
    assert.deepEqual(nota, { id: segunda.id + 1, titulo: 'a'.repeat(100), contenido: 'b'.repeat(5000) });
    const minima = await solicitar('POST', '/api/notas', { titulo: ' a ', contenido: ' b ' });
    assert.equal(minima.status, 201);
    assert.deepEqual(await minima.json(), { id: nota.id + 1, titulo: 'a', contenido: 'b' });
  });
  await t.test('JSON malformado: 400 sin publicar el texto recibido', async () => {
    const res = await fetch(`${base}/api/notas`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
    });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'El cuerpo debe contener JSON válido.' });
  });
  await t.test('.env no se sirve y el CRUD no utiliza IA', async () => {
    const res = await solicitar('GET', '/.env');
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Ruta no encontrada.' });
    assert.equal(intentosExternos, 0);
    assert.equal(proveedor.mock.callCount(), 0);
  });
  await t.test('Express 5 propaga errores de rutas async al middleware centralizado', async () => {
    const aislada = express();
    aislada.get('/inesperado', async () => { throw new Error('DETALLE_INTERNO_NO_PUBLICO'); });
    aislada.get('/conocido', async () => { throw new AppError(409, 'Conflicto controlado'); });
    aislada.use(errorHandler);
    const url = await iniciarServidor(aislada, t);
    const inesperado = await fetch(`${url}/inesperado`);
    assert.equal(inesperado.status, 500);
    assert.deepEqual(await inesperado.json(), { error: 'Error interno' });
    const conocido = await fetch(`${url}/conocido`);
    assert.equal(conocido.status, 409);
    assert.deepEqual(await conocido.json(), { error: 'Conflicto controlado' });
  });
});
