const OpenAI = require('openai');
const { AppError } = require('../utils/errors');
const uso = require('./uso.service');
const contexto = require('../config/contexto');
let cliente;
const SYSTEM = 'Eres un asistente útil. Responde en español.';

function crearClienteDeepSeek() {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) throw new AppError(503, 'IA_NO_DISPONIBLE');
  if (!cliente) cliente = new OpenAI({
    apiKey, baseURL: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
    maxRetries: 0, timeout: 30000, logLevel: 'off',
  });
  return cliente;
}

function obtenerModeloDeepSeek() {
  return process.env.DEEPSEEK_MODEL || 'deepseek-chat';
}

function validarRespuesta(texto, metricas) {
  if (typeof texto !== 'string' || !texto.trim() || !metricas) {
    console.warn('[DeepSeek] respuesta sin texto o consumo válido.');
    throw new AppError(502, 'IA_NO_DISPONIBLE');
  }
}

function sanitizar(error) {
  if (error instanceof AppError || error instanceof OpenAI.APIError) return error;
  console.warn('[DeepSeek] fallo al preparar o procesar la solicitud.');
  return new AppError(502, 'IA_NO_DISPONIBLE');
}

async function preguntar(texto, system = SYSTEM) {
  const client = servicio.crearClienteDeepSeek();
  const modelo = obtenerModeloDeepSeek();
  let metricas = null;
  let estado = 'error';
  try {
    const resultado = await client.chat.completions.create({
      model: modelo, max_tokens: 1024,
      messages: [{ role: 'system', content: system }, { role: 'user', content: texto }],
    });
    const contenido = resultado?.choices?.[0]?.message?.content;
    metricas = uso.metricas(resultado?.usage);
    validarRespuesta(contenido, metricas);
    estado = 'ok';
    return { respuesta: contenido.trim(), uso: {
      input_tokens: metricas.input_tokens, output_tokens: metricas.output_tokens,
    } };
  } catch (error) {
    throw sanitizar(error);
  } finally {
    await uso.registrar({ modelo, uso: metricas, estado,
      operacion: contexto.getStore()?.operacion || 'pregunta' });
  }
}

async function* transmitir(texto, system = SYSTEM, historial = [], signal) {
  const client = servicio.crearClienteDeepSeek();
  const modelo = obtenerModeloDeepSeek();
  let metricas = null;
  let respuesta = '';
  let estado = 'error';
  try {
    const stream = await client.chat.completions.create({
      model: modelo, max_tokens: 1024, stream: true, stream_options: { include_usage: true },
      messages: [{ role: 'system', content: system }, ...historial, { role: 'user', content: texto }],
    }, { signal });
    for await (const chunk of stream) {
      if (chunk.usage) metricas = uso.metricas(chunk.usage);
      const texto = chunk.choices?.[0]?.delta?.content;
      if (typeof texto === 'string' && texto) {
        respuesta += texto;
        yield { tipo: 'delta', texto };
      }
    }
    if (signal?.aborted) return;
    validarRespuesta(respuesta, metricas);
    estado = 'ok';
    yield { tipo: 'fin', respuesta: respuesta.trim(), uso: {
      input_tokens: metricas.input_tokens, output_tokens: metricas.output_tokens,
    } };
  } catch (error) {
    if (!signal?.aborted) throw sanitizar(error);
  } finally {
    await uso.registrar({ modelo, uso: metricas, estado: signal?.aborted ? 'cancelado' : estado,
      operacion: 'conversacion' });
  }
}

const servicio = { crearClienteDeepSeek, obtenerModeloDeepSeek, preguntar, transmitir };
module.exports = servicio;
