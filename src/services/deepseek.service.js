const OpenAI = require('openai');
const { AppError } = require('../utils/errors');

// El cliente solo se crea cuando se solicita; importar este módulo no requiere clave.
// Crear el cliente no envía peticiones. Las llamadas se implementarán en la fase 2.
function crearClienteDeepSeek() {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();

  if (!apiKey) {
    throw new AppError(503, 'El servicio de IA no está configurado.');
  }

  return new OpenAI({
    apiKey,
    baseURL: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
  });
}

function obtenerModeloDeepSeek() {
  return process.env.DEEPSEEK_MODEL || 'deepseek-chat';
}

module.exports = { crearClienteDeepSeek, obtenerModeloDeepSeek };
