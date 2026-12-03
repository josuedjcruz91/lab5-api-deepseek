const { Router } = require('express');
const { z } = require('zod');
const validar = require('../middlewares/validar');
const limitarIA = require('../middlewares/limitarIA');
const conversaciones = require('../services/conversaciones.service');
const { AppError } = require('../utils/errors');
const enviarStream = require('../utils/stream');

const router = Router();
router.param('id', (req, res, next, id) => {
  if (!z.uuid().safeParse(id).success) return next(new AppError(400, 'ID de conversación inválido'));
  next();
});

router.get('/', async (req, res) => res.json(await conversaciones.listar(req.sesion)));
router.post('/', validar(z.object({}).strict().optional()), async (req, res) => {
  res.status(201).json(await conversaciones.crear(req.sesion));
});
router.get('/:id', async (req, res) => res.json(await conversaciones.buscar(req.params.id, req.sesion)));
router.delete('/:id', async (req, res) => {
  await conversaciones.eliminar(req.params.id, req.sesion);
  res.status(204).end();
});
router.post('/:id/mensajes/stream', validar(z.object({
  pregunta: z.string().trim().min(3).max(2000),
}).strict()), limitarIA, async (req, res, next) => {
  await conversaciones.buscar(req.params.id, req.sesion);
  return enviarStream(req, res, next, (signal) =>
    conversaciones.conversar(req.params.id, req.sesion, req.body.pregunta, signal));
});

module.exports = router;
