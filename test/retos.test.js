const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const express = require('express');
const { execFileSync } = require('node:child_process');
const app = require('../src/app');
const prisma = require('../src/config/database');
const deepseek = require('../src/services/deepseek.service');
const { crearLimitadorIA } = require('../src/middlewares/limitarIA');

test('Supertest: conversación, streaming, privacidad y persistencia', async (t) => {
  t.mock.method(globalThis, 'fetch', () => { throw new Error('No se permite llamar a un proveedor real.'); });
  const usuario = request.agent(app);
  const ajeno = request.agent(app);
  const creada = await usuario.post('/api/ia/conversaciones').expect(201);
  const id = creada.body.id;

  await t.test('la cookie de sesión es HttpOnly y la conversación empieza vacía', async () => {
    assert.match(creada.headers['set-cookie'][0], /HttpOnly/);
    assert.match(creada.headers['set-cookie'][0], /SameSite=Strict/);
    const res = await usuario.get(`/api/ia/conversaciones/${id}`).expect(200);
    assert.deepEqual(res.body.mensajes, []);
    assert.equal(res.body.sesion, undefined);
  });

  await t.test('otra sesión no puede listar, leer, borrar ni usar la conversación', async (t) => {
    const stub = t.mock.method(deepseek, 'transmitir', async function* () { assert.fail('No debe llamar a IA'); });
    assert.deepEqual((await ajeno.get('/api/ia/conversaciones').expect(200)).body, []);
    await ajeno.get(`/api/ia/conversaciones/${id}`).expect(404);
    await ajeno.delete(`/api/ia/conversaciones/${id}`).expect(404);
    await ajeno.post(`/api/ia/conversaciones/${id}/mensajes/stream`).send({ pregunta: 'Pregunta válida' }).expect(404);
    assert.equal(stub.mock.callCount(), 0);
  });

  await t.test('envía deltas, guarda el turno y reenvía el historial al siguiente turno', async (t) => {
    const stub = t.mock.method(deepseek, 'transmitir', async function* () {
      yield { tipo: 'delta', texto: 'Hola ' };
      yield { tipo: 'delta', texto: 'mundo' };
      yield { tipo: 'fin', respuesta: 'Hola mundo', uso: { input_tokens: 10, output_tokens: 2 } };
    });
    const primero = await usuario.post(`/api/ia/conversaciones/${id}/mensajes/stream`).send({ pregunta: 'Primera pregunta' }).expect(200);
    assert.match(primero.headers['content-type'], /text\/event-stream/);
    assert.match(primero.text, /event: delta/);
    assert.match(primero.text, /event: fin/);
    assert.ok(primero.text.indexOf('Hola ') < primero.text.indexOf('mundo'));
    assert.deepEqual(stub.mock.calls[0].arguments[2], []);
    await usuario.post(`/api/ia/conversaciones/${id}/mensajes/stream`).send({ pregunta: 'Segunda pregunta' }).expect(200);
    assert.deepEqual(stub.mock.calls[1].arguments[2], [
      { role: 'user', content: 'Primera pregunta' }, { role: 'assistant', content: 'Hola mundo' },
    ]);
    const actual = await usuario.get(`/api/ia/conversaciones/${id}`).expect(200);
    assert.equal(actual.body.mensajes.length, 4);
    assert.equal(actual.body.titulo, 'Primera pregunta');
  });

  await t.test('preguntas inválidas no se envían ni se guardan', async (t) => {
    const stub = t.mock.method(deepseek, 'transmitir', async function* () { assert.fail('No debe llamar a IA'); });
    for (const pregunta of ['', 'ab', '   ', 'a'.repeat(2001)]) {
      await usuario.post(`/api/ia/conversaciones/${id}/mensajes/stream`).send({ pregunta }).expect(400);
    }
    await usuario.post('/api/ia/conversaciones/no-es-uuid/mensajes/stream').send({ pregunta: 'Pregunta válida' }).expect(400);
    assert.equal(stub.mock.callCount(), 0);
    assert.equal((await usuario.get(`/api/ia/conversaciones/${id}`)).body.mensajes.length, 4);
  });

  await t.test('un error a mitad del stream no guarda el turno incompleto ni expone detalles', async (t) => {
    t.mock.method(deepseek, 'transmitir', async function* () {
      yield { tipo: 'delta', texto: 'Texto parcial de prueba' };
      throw new Error('DETALLE_PRIVADO');
    });
    const res = await usuario.post(`/api/ia/conversaciones/${id}/mensajes/stream`).send({ pregunta: 'Pregunta válida' }).expect(200);
    assert.match(res.text, /event: error/);
    assert.equal(res.text.includes('DETALLE_PRIVADO'), false);
    assert.equal((await usuario.get(`/api/ia/conversaciones/${id}`)).body.mensajes.length, 4);
  });

  await t.test('stream del SDK mapea tokens, incluye el historial y registra el costo de la sesión', async (t) => {
    async function* chunks() {
      yield { choices: [{ delta: { content: 'Respuesta ' } }] };
      yield { choices: [{ delta: { content: 'simulada' } }] };
      yield { choices: [], usage: { prompt_tokens: 100, completion_tokens: 20, prompt_cache_hit_tokens: 40 } };
    }
    const create = t.mock.fn(async () => chunks());
    t.mock.method(deepseek, 'crearClienteDeepSeek', () => ({ chat: { completions: { create } } }));
    const res = await usuario.post(`/api/ia/conversaciones/${id}/mensajes/stream`).send({ pregunta: 'Tercera pregunta' }).expect(200);
    assert.match(res.text, /"input_tokens":100/);
    assert.match(res.text, /"output_tokens":20/);
    const llamada = create.mock.calls[0].arguments;
    assert.equal(llamada[0].stream, true);
    assert.deepEqual(llamada[0].stream_options, { include_usage: true });
    assert.equal(llamada[0].messages.length, 6);
    assert.ok(llamada[1].signal instanceof AbortSignal);
    const estadistica = await usuario.get('/api/ia/uso').expect(200);
    assert.equal(estadistica.body.entrada, 100);
    assert.equal(estadistica.body.salida, 20);
    const tarifas = estadistica.body.tarifas;
    const esperado = (60 * tarifas.entrada + 40 * tarifas.cache + 20 * tarifas.salida) / 1e6;
    assert.ok(Math.abs(estadistica.body.costoEstimadoUSD - esperado) < 1e-12);
    assert.equal(estadistica.body.solicitudes, 1);
    assert.equal(estadistica.body.referencia, true);
    assert.equal((await ajeno.get('/api/ia/uso')).body.solicitudes, 0);
  });

  await t.test('métricas ausentes quedan como desconocidas y nunca se inventa el gasto', async (t) => {
    t.mock.method(console, 'warn', () => {});
    t.mock.method(deepseek, 'crearClienteDeepSeek', () => ({ chat: { completions: {
      create: async () => ({ choices: [{ message: { content: 'Texto simulado' } }] }),
    } } }));
    await usuario.post('/api/ia/preguntar').send({ pregunta: 'Pregunta válida' }).expect(502);
    const res = await usuario.get('/api/ia/uso').expect(200);
    assert.equal(res.body.sinMetricas, 1);
    assert.equal(res.body.peticiones[0].costoUSD, null);
    assert.equal(res.body.peticiones[0].entrada, null);
    assert.equal(res.body.entrada, 100);
  });

  await t.test('evita turnos simultáneos y borrados durante una generación activa', async (t) => {
    let continuar;
    let iniciada;
    const puerta = new Promise((resolve) => { continuar = resolve; });
    const inicio = new Promise((resolve) => { iniciada = resolve; });
    t.after(() => continuar());
    const stub = t.mock.method(deepseek, 'transmitir', async function* () {
      iniciada();
      yield { tipo: 'delta', texto: 'Texto simulado' };
      await puerta;
      yield { tipo: 'fin', respuesta: 'Texto simulado', uso: { input_tokens: 1, output_tokens: 1 } };
    });
    const primero = usuario.post(`/api/ia/conversaciones/${id}/mensajes/stream`)
      .send({ pregunta: 'Pregunta simultánea de prueba' }).then((res) => res);
    await inicio;
    await usuario.post(`/api/ia/conversaciones/${id}/mensajes/stream`).send({ pregunta: 'Otro turno' }).expect(409);
    await usuario.delete(`/api/ia/conversaciones/${id}`).expect(409);
    await ajeno.delete(`/api/ia/conversaciones/${id}`).expect(404);
    continuar();
    assert.equal((await primero).status, 200);
    assert.equal(stub.mock.callCount(), 1);
  });

  await t.test('SQLite conserva una nota al leerla desde un nuevo proceso Node', async () => {
    const nota = (await usuario.post('/api/notas').send({ titulo: 'Persistencia verificada', contenido: 'Fixture de pruebas, no datos del usuario.' }).expect(201)).body;
    const codigo = `const p=require('./src/config/database');p.nota.findUnique({where:{id:${nota.id}}}).then(n=>console.log(JSON.stringify(n))).finally(()=>p.$disconnect());`;
    const resultado = execFileSync(process.execPath, ['-e', codigo], { encoding: 'utf8', env: process.env });
    assert.deepEqual(JSON.parse(resultado.trim()), nota);
    await usuario.delete(`/api/notas/${nota.id}`).expect(204);
    await usuario.get('/api/notas/9007199254740991').expect(404);
    await usuario.delete('/api/notas/9007199254740991').expect(404);
  });

  await t.test('eliminar una conversación elimina sus mensajes en cascada', async () => {
    await usuario.delete(`/api/ia/conversaciones/${id}`).expect(204);
    await usuario.get(`/api/ia/conversaciones/${id}`).expect(404);
    assert.equal(await prisma.mensaje.count({ where: { conversacionId: id } }), 0);
  });
});

test('Supertest: express-rate-limit corta las llamadas antes de gastar créditos', async () => {
  const aislada = express();
  let llamadas = 0;
  aislada.post('/api/ia/preguntar', crearLimitadorIA({ limit: 2, windowMs: 60000 }), (req, res) => {
    llamadas++; res.json({ ok: true });
  });
  await request(aislada).post('/api/ia/preguntar').expect(200);
  await request(aislada).post('/api/ia/preguntar').expect(200);
  const res = await request(aislada).post('/api/ia/preguntar').expect(429);
  assert.deepEqual(res.body, { error: 'LIMITE_IA_ALCANZADO' });
  assert.ok(Number(res.headers['retry-after']) > 0);
  assert.equal(llamadas, 2);
});
