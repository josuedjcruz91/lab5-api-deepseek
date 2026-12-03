const prisma = require('../config/database');
const contexto = require('../config/contexto');

// Referencia configurable USD / millón de tokens, no una factura del proveedor.
function tarifas() {
  const leer = (nombre, referencia) => {
    const valor = process.env[nombre];
    return valor !== undefined && valor !== '' && Number.isFinite(Number(valor)) && Number(valor) >= 0
      ? Number(valor) : referencia;
  };
  return {
    entrada: leer('IA_USD_ENTRADA_MILLON', 0.30),
    salida: leer('IA_USD_SALIDA_MILLON', 1.20),
    cache: leer('IA_USD_CACHE_MILLON', 0.006),
  };
}

function metricas(usage) {
  const valido = (valor) => Number.isSafeInteger(valor) && valor >= 0;
  if (!valido(usage?.prompt_tokens) || !valido(usage?.completion_tokens)) return null;
  return {
    input_tokens: usage.prompt_tokens, output_tokens: usage.completion_tokens,
    cache_tokens: valido(usage.prompt_cache_hit_tokens)
      ? Math.min(usage.prompt_cache_hit_tokens, usage.prompt_tokens) : null,
  };
}

async function registrar({ modelo, uso, operacion, estado }) {
  const tarifa = tarifas();
  const cache = uso?.cache_tokens ?? 0; // Si no hay desglose, estimación conservadora sin caché.
  return prisma.usoIA.create({ data: {
    sesion: contexto.getStore()?.sesion || 'sistema', modelo, operacion, estado,
    entrada: uso?.input_tokens ?? null, salida: uso?.output_tokens ?? null,
    cache: uso?.cache_tokens ?? null,
    costoUSD: uso ? ((uso.input_tokens - cache) * tarifa.entrada
      + cache * tarifa.cache + uso.output_tokens * tarifa.salida) / 1e6 : null,
    tarifaEntrada: tarifa.entrada, tarifaSalida: tarifa.salida, tarifaCache: tarifa.cache,
  } });
}

async function diario(sesion) {
  const dia = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const inicio = new Date(`${dia}T00:00:00-06:00`);
  const where = { sesion, creado: { gte: inicio, lt: new Date(inicio.getTime() + 86400000) } };
  const [total, pendientes, peticiones] = await Promise.all([
    prisma.usoIA.aggregate({ where, _sum: { entrada: true, salida: true, costoUSD: true }, _count: true }),
    prisma.usoIA.count({ where: { ...where, costoUSD: null } }),
    prisma.usoIA.findMany({ where, orderBy: { creado: 'desc' }, take: 50,
      select: { id: true, creado: true, modelo: true, operacion: true, estado: true,
        entrada: true, salida: true, costoUSD: true } }),
  ]);
  return { dia, zonaHoraria: 'America/Costa_Rica', moneda: 'USD',
    entrada: total._sum.entrada || 0, salida: total._sum.salida || 0,
    costoEstimadoUSD: total._sum.costoUSD || 0, solicitudes: total._count,
    sinMetricas: pendientes, tarifas: tarifas(), referencia: true, peticiones };
}

module.exports = { registrar, diario, metricas, tarifas };
