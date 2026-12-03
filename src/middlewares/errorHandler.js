const { AppError } = require('../utils/errors');
const OpenAI = require('openai');

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof OpenAI.APIError) {
    const statusCode = error.status === 429 ? 429 : error.status === 503 ? 503 : 502;
    const estado = Number.isInteger(error.status) ? error.status : 'sin_estado';
    console.warn(`[DeepSeek] solicitud fallida (HTTP ${estado}).`);
    return res.status(statusCode).json({ error: 'IA_NO_DISPONIBLE' });
  }

  if (error instanceof AppError) {
    const respuesta = { error: error.message };

    if (error.detalles) {
      respuesta.detalles = error.detalles;
    }

    return res.status(error.statusCode).json(respuesta);
  }

  if (error instanceof SyntaxError && error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo debe contener JSON válido.' });
  }

  return res.status(500).json({ error: 'Error interno' });
}

module.exports = errorHandler;
