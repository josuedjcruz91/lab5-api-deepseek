const OpenAI = require('openai');
const { AppError } = require('./errors');

async function enviarStream(req, res, next, fuente) {
  const controller = new AbortController();
  const cerrar = () => { if (!res.writableFinished) controller.abort(); };
  res.on('close', cerrar);
  let timer;
  let iterador;
  try {
    iterador = fuente(controller.signal)[Symbol.asyncIterator]();
    let item = await iterador.next();
    if (item.done) throw new AppError(502, 'IA_NO_DISPONIBLE');
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    timer = setInterval(() => { if (!res.destroyed) res.write(': heartbeat\n\n'); }, 15000);
    while (!item.done && !res.destroyed) {
      res.write(`event: ${item.value.tipo}\ndata: ${JSON.stringify(item.value)}\n\n`);
      item = await iterador.next();
    }
    res.end();
  } catch (error) {
    if (!res.headersSent) return next(error);
    if (!res.destroyed) {
      const status = error instanceof OpenAI.APIError
        ? (error.status === 429 ? 429 : error.status === 503 ? 503 : 502)
        : error instanceof AppError ? error.statusCode : 502;
      res.write(`event: error\ndata: ${JSON.stringify({ error: 'IA_NO_DISPONIBLE', status })}\n\n`);
      res.end();
    }
  } finally {
    clearInterval(timer);
    if (iterador?.return) await iterador.return();
    res.off('close', cerrar);
  }
}

module.exports = enviarStream;
