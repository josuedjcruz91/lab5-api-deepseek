const { AppError } = require('../utils/errors');

// Recibe un esquema Zod y valida el cuerpo JSON de una petición.
function validar(schema) {
  return (req, res, next) => {
    const resultado = schema.safeParse(req.body);

    if (!resultado.success) {
      // Solo publicar el campo y el mensaje; nunca los valores recibidos.
      const detalles = resultado.error.issues.map((issue) => ({
        campo: issue.path.join('.') || issue.keys?.join(', ') || 'body',
        mensaje: issue.code === 'unrecognized_keys'
          ? 'No se permiten campos adicionales.'
          : issue.message,
      }));

      return next(new AppError(400, 'Datos de entrada inválidos.', detalles));
    }

    req.body = resultado.data;
    return next();
  };
}

module.exports = validar;
