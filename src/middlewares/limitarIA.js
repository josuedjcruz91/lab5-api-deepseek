const { rateLimit } = require('express-rate-limit');

function crearLimitadorIA(opciones = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.IA_RATE_LIMIT_MAX) || 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'LIMITE_IA_ALCANZADO' },
    ...opciones,
  });
}

module.exports = crearLimitadorIA();
module.exports.crearLimitadorIA = crearLimitadorIA;
