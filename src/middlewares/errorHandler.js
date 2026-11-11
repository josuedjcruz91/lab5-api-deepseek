const { AppError } = require('../utils/errors');

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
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
