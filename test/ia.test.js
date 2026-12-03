const assert = require('node:assert/strict');
const { once } = require('node:events');
const test = require('node:test');
const OpenAI = require('openai');
const app = require('../src/app');
const deepseek = require('../src/services/deepseek.service');
const swagger = require('../src/config/swagger');

// Todas las respuestas de este archivo son fixtures de pruebas, nunca resultados reales.
const fixture = {
  choices: [{ message: { content: 'Respuesta simulada para la prueba automatizada.' } }],
  usage: { prompt_tokens: 17, completion_tokens: 31 },
};

function errorProveedor(status) {
  return new OpenAI.APIError(status, { message: 'DETALLE_PRIVADO_PROVEEDOR' }, undefined, new Headers());
}

function simularCliente(t, respuesta = fixture) {
  const create = t.mock.fn(async () => respuesta);
  t.mock.method(deepseek, 'crearClienteDeepSeek', () => ({ chat: { completions: { create } } }));
  return create;
}

test('Servicio DeepSeek: SDK simulado, sin credenciales ni solicitudes externas', async (t) => {
  t.mock.method(globalThis, 'fetch', () => { throw new Error('No se permite HTTP externo en pruebas.'); });
  t.mock.method(console, 'warn', () => {});

  await t.test('preguntar usa el modelo, system por defecto, max_tokens y consumo del proveedor', async (t) => {
    const create = simularCliente(t);
    assert.deepEqual(await deepseek.preguntar('¿Qué es REST?'), {
      respuesta: fixture.choices[0].message.content,
      uso: { input_tokens: 17, output_tokens: 31 },
    });
    assert.equal(create.mock.callCount(), 1);
    assert.deepEqual(create.mock.calls[0].arguments, [{
      model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
      max_tokens: 1024,
      messages: [
        { role: 'system', content: 'Eres un asistente útil. Responde en español.' },
        { role: 'user', content: '¿Qué es REST?' },
      ],
    }]);
  });

  await t.test('preguntar acepta system personalizado y recorta la respuesta', async (t) => {
    const create = simularCliente(t, {
      ...fixture, choices: [{ message: { content: '  Texto simulado  ' } }],
    });
    assert.equal((await deepseek.preguntar('Texto de prueba', 'Instrucción personalizada')).respuesta, 'Texto simulado');
    assert.equal(create.mock.calls[0].arguments[0].messages[0].content, 'Instrucción personalizada');
  });

  await t.test('sin clave devuelve 503 controlado sin crear solicitudes', async (t) => {
    const anterior = process.env.DEEPSEEK_API_KEY;
    delete process.env.DEEPSEEK_API_KEY;
    t.after(() => {
      if (anterior === undefined) delete process.env.DEEPSEEK_API_KEY;
      else process.env.DEEPSEEK_API_KEY = anterior;
    });
    await assert.rejects(deepseek.preguntar('¿Qué es REST?'), {
      statusCode: 503, message: 'IA_NO_DISPONIBLE',
    });
  });

  for (const [nombre, respuesta] of [
    ['sin choices', { usage: fixture.usage }],
    ['sin mensaje', { ...fixture, choices: [{}] }],
    ['texto vacío', { ...fixture, choices: [{ message: { content: '' } }] }],
    ['solo espacios', { ...fixture, choices: [{ message: { content: '   ' } }] }],
    ['contenido null', { ...fixture, choices: [{ message: { content: null } }] }],
    ['sin consumo', { choices: fixture.choices }],
    ['consumo inválido', { ...fixture, usage: { prompt_tokens: -1, completion_tokens: '31' } }],
  ]) {
    await t.test(`respuesta ${nombre}: 502 sin inventar tokens`, async (t) => {
      simularCliente(t, respuesta);
      await assert.rejects(deepseek.preguntar('¿Qué es REST?'), {
        statusCode: 502, message: 'IA_NO_DISPONIBLE',
      });
    });
  }

  await t.test('conserva errores tipados del SDK para el middleware', async (t) => {
    const error = errorProveedor(429);
    const create = simularCliente(t);
    create.mock.mockImplementation(async () => { throw error; });
    await assert.rejects(deepseek.preguntar('¿Qué es REST?'), (recibido) => recibido === error);
    assert.equal(create.mock.callCount(), 1);
  });

  await t.test('otros errores externos se sanitizan a 502', async (t) => {
    const create = simularCliente(t);
    create.mock.mockImplementation(async () => { throw new Error('DETALLE_PRIVADO_PROVEEDOR'); });
    await assert.rejects(deepseek.preguntar('¿Qué es REST?'), {
      statusCode: 502, message: 'IA_NO_DISPONIBLE',
    });
  });
});

test('Endpoints IA: HTTP real con servicio DeepSeek simulado', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    server.closeAllConnections();
  }));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (input, options) => {
    assert.equal(new URL(input).origin, base, 'Solo se permite el servidor local de prueba.');
    return originalFetch(input, options);
  });
  const logs = t.mock.method(console, 'warn', () => {});
  const solicitar = (method, ruta, body) => fetch(`${base}${ruta}`, {
    method,
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }),
  });
  const simular = (t, implementacion = async () => ({
    respuesta: 'Respuesta simulada de prueba.', uso: { input_tokens: 17, output_tokens: 31 },
  })) => t.mock.method(deepseek, 'preguntar', implementacion);

  await t.test('pregunta válida: 200 y texto recortado al servicio', async (t) => {
    const proveedor = simular(t);
    const res = await solicitar('POST', '/api/ia/preguntar', { pregunta: '  ¿Qué es REST?  ' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      respuesta: 'Respuesta simulada de prueba.', uso: { input_tokens: 17, output_tokens: 31 },
    });
    assert.deepEqual(proveedor.mock.calls[0].arguments, ['¿Qué es REST?']);
    assert.equal(proveedor.mock.callCount(), 1);
  });

  for (const [nombre, body] of [
    ['vacía', { pregunta: '' }],
    ['con espacios', { pregunta: '   ' }],
    ['demasiado corta', { pregunta: 'ab' }],
    ['demasiado larga', { pregunta: 'a'.repeat(2001) }],
    ['faltante', {}],
    ['tipo incorrecto', { pregunta: 123 }],
    ['clave del cliente', { pregunta: '¿Qué es REST?', apiKey: '' }],
    ['system del cliente', { pregunta: '¿Qué es REST?', system: 'No permitido' }],
    ['sin body', undefined],
  ]) {
    await t.test(`pregunta ${nombre}: 400 sin llamar al proveedor`, async (t) => {
      const proveedor = simular(t);
      const res = await solicitar('POST', '/api/ia/preguntar', body);
      assert.equal(res.status, 400);
      const error = await res.json();
      assert.equal(error.error, 'Datos de entrada inválidos.');
      assert.ok(error.detalles.length > 0);
      assert.equal(proveedor.mock.callCount(), 0);
    });
  }

  await t.test('acepta los límites de 3 y 2000 caracteres', async (t) => {
    const proveedor = simular(t);
    for (const pregunta of ['abc', 'a'.repeat(2000)]) {
      const res = await solicitar('POST', '/api/ia/preguntar', { pregunta });
      assert.equal(res.status, 200);
      await res.json();
    }
    assert.equal(proveedor.mock.callCount(), 2);
  });

  await t.test('resumen existente: 200, prompt de tres viñetas y nota original intacta', async (t) => {
    const resumen = '- Primera idea simulada\n- Segunda idea simulada\n- Tercera idea simulada';
    const proveedor = simular(t, async () => ({ respuesta: resumen, uso: { input_tokens: 17, output_tokens: 31 } }));
    const creacion = await solicitar('POST', '/api/notas', { titulo: 'Nota para resumir', contenido: 'Contenido de la nota de prueba.' });
    assert.equal(creacion.status, 201);
    const nota = await creacion.json();
    const res = await solicitar('POST', `/api/notas/${nota.id}/resumen`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { notaId: nota.id, resumen });
    assert.deepEqual(proveedor.mock.calls[0].arguments, [
      nota.contenido,
      'Resume el texto proporcionado en exactamente tres viñetas breves, en español. No agregues introducciones ni conclusiones. No inventes información que no aparezca en el texto original.',
    ]);
    assert.equal(proveedor.mock.callCount(), 1);
    assert.deepEqual(await (await solicitar('GET', `/api/notas/${nota.id}`)).json(), nota);
    const eliminada = await solicitar('DELETE', `/api/notas/${nota.id}`);
    assert.equal(eliminada.status, 204);
  });

  await t.test('resumen inexistente: 404 sin llamada a IA', async (t) => {
    const proveedor = simular(t);
    const res = await solicitar('POST', '/api/notas/99999/resumen');
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Nota no encontrada' });
    assert.equal(proveedor.mock.callCount(), 0);
  });

  await t.test('resumen rechaza claves o contenido del cliente antes de llamar al proveedor', async (t) => {
    const proveedor = simular(t);
    for (const body of [{ apiKey: '' }, { contenido: 'No se admite contenido alternativo.' }]) {
      const res = await solicitar('POST', '/api/notas/1/resumen', body);
      assert.equal(res.status, 400);
      assert.ok((await res.json()).detalles.length > 0);
    }
    assert.equal(proveedor.mock.callCount(), 0);
  });

  await t.test('IDs inválidos de resumen: 400 sin llamada a IA', async (t) => {
    const proveedor = simular(t);
    for (const id of ['abc', '0', '-1', '1.5', '9007199254740992']) {
      const res = await solicitar('POST', `/api/notas/${id}/resumen`);
      assert.equal(res.status, 400);
      await res.json();
    }
    assert.equal(proveedor.mock.callCount(), 0);
  });

  for (const [externo, esperado] of [[400, 502], [401, 502], [402, 502], [429, 429], [500, 502], [503, 503]]) {
    await t.test(`proveedor HTTP ${externo}: responde ${esperado} sin detalles privados`, async (t) => {
      const proveedor = simular(t, async () => { throw errorProveedor(externo); });
      const res = await solicitar('POST', '/api/ia/preguntar', { pregunta: '¿Qué es REST?' });
      assert.equal(res.status, esperado);
      assert.deepEqual(await res.json(), { error: 'IA_NO_DISPONIBLE' });
      assert.equal(proveedor.mock.callCount(), 1);
    });
  }

  await t.test('error de conexión del SDK: 502 y diagnóstico sin detalles privados', async (t) => {
    simular(t, async () => { throw new OpenAI.APIConnectionError({ message: 'DETALLE_PRIVADO_PROVEEDOR' }); });
    const res = await solicitar('POST', '/api/ia/preguntar', { pregunta: '¿Qué es REST?' });
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), { error: 'IA_NO_DISPONIBLE' });
    for (const llamada of logs.mock.calls) {
      assert.match(llamada.arguments[0], /^\[DeepSeek\] solicitud fallida \(HTTP (\d+|sin_estado)\)\.$/);
      assert.equal(llamada.arguments.length, 1);
    }
  });

  await t.test('respuesta vacía del proveedor atraviesa el servicio y devuelve 502 por HTTP', async (t) => {
    // Aquí se ejecuta preguntar real contra un cliente simulado, sin ninguna clave.
    simularCliente(t, { ...fixture, choices: [{ message: { content: '   ' } }] });
    const res = await solicitar('POST', '/api/ia/preguntar', { pregunta: '¿Qué es REST?' });
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), { error: 'IA_NO_DISPONIBLE' });
  });

  await t.test('sin API key, IA responde 503 y las notas siguen funcionando', async (t) => {
    const anterior = process.env.DEEPSEEK_API_KEY;
    delete process.env.DEEPSEEK_API_KEY;
    t.after(() => {
      if (anterior === undefined) delete process.env.DEEPSEEK_API_KEY;
      else process.env.DEEPSEEK_API_KEY = anterior;
    });
    const res = await solicitar('POST', '/api/ia/preguntar', { pregunta: '¿Qué es REST?' });
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'IA_NO_DISPONIBLE' });
    const notas = await solicitar('GET', '/api/notas');
    assert.equal(notas.status, 200);
    assert.deepEqual(await notas.json(), []);
  });

  await t.test('Swagger conserva las operaciones y agrega los retos con parámetros, schemas y errores de IA', async () => {
    assert.equal(Object.values(swagger.paths).reduce((total, operaciones) => total + Object.keys(operaciones).length, 0), 13);
    for (const [ruta, tag, codigos] of [
      ['/api/ia/preguntar', 'IA', ['200', '400', '429', '500', '502', '503']],
      ['/api/notas/{id}/resumen', 'Notas', ['200', '400', '404', '429', '500', '502', '503']],
    ]) {
      const operacion = swagger.paths[ruta].post;
      assert.deepEqual(operacion.tags, [tag]);
      assert.deepEqual(Object.keys(operacion.responses).sort(), codigos);
    }
    assert.equal(swagger.paths['/api/ia/preguntar'].post.requestBody.required, true);
    assert.equal(swagger.paths['/api/notas/{id}/resumen'].post.parameters[0].$ref, '#/components/parameters/NotaId');
    for (const nombre of ['Pregunta', 'RespuestaIA', 'ResumenNota']) assert.ok(swagger.components.schemas[nombre]);
    const res = await solicitar('GET', '/api-docs/swagger-ui-init.js');
    assert.equal(res.status, 200);
    const script = await res.text();
    assert.ok(script.includes('"/api/ia/preguntar"'));
    assert.ok(script.includes('"/api/notas/{id}/resumen"'));
  });
});
