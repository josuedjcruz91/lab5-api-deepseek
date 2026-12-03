const { Router } = require('express');
const { z } = require('zod');
const deepseek = require('../services/deepseek.service');
const validar = require('../middlewares/validar');
const limitarIA = require('../middlewares/limitarIA');
const uso = require('../services/uso.service');
const enviarStream = require('../utils/stream');

const router = Router();

const preguntaSchema = z.object({
  pregunta: z.string({ error: 'La pregunta debe ser un string.' })
    .trim()
    .min(3, 'La pregunta debe tener al menos 3 caracteres.')
    .max(2000, 'La pregunta debe tener como máximo 2000 caracteres.'),
}).strict();

/**
 * @openapi
 * tags:
 *   - name: IA
 *     description: Preguntas a DeepSeek; cada solicitud válida puede consumir créditos.
 * components:
 *   schemas:
 *     Pregunta:
 *       type: object
 *       additionalProperties: false
 *       required: [pregunta]
 *       properties:
 *         pregunta:
 *           type: string
 *           minLength: 3
 *           maxLength: 2000
 *           description: Texto obligatorio; se recortan espacios antes de validar.
 *       example:
 *         pregunta: ¿Qué es una API REST?
 *     RespuestaIA:
 *       type: object
 *       required: [respuesta, uso]
 *       properties:
 *         respuesta:
 *           type: string
 *         uso:
 *           type: object
 *           description: Consumo reportado por el proveedor; los ejemplos son ilustrativos.
 *           required: [input_tokens, output_tokens]
 *           properties:
 *             input_tokens:
 *               type: integer
 *               minimum: 0
 *             output_tokens:
 *               type: integer
 *               minimum: 0
 *       example:
 *         respuesta: Una API REST permite intercambiar recursos mediante HTTP.
 *         uso:
 *           input_tokens: 20
 *           output_tokens: 80
 *     ResumenNota:
 *       type: object
 *       required: [notaId, resumen]
 *       properties:
 *         notaId:
 *           type: integer
 *           minimum: 1
 *           maximum: 9007199254740991
 *         resumen:
 *           type: string
 *       example:
 *         notaId: 1
 *         resumen: "- Primera idea\n- Segunda idea\n- Tercera idea"
 *   responses:
 *     IAError:
 *       description: IA no disponible; sin detalles internos del proveedor.
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Error'
 *           example:
 *             error: IA_NO_DISPONIBLE
 * /api/ia/preguntar:
 *   post:
 *     tags: [IA]
 *     summary: Realizar una pregunta a DeepSeek
 *     description: Usa créditos del proveedor. No hay reintentos automáticos.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Pregunta'
 *     responses:
 *       '200':
 *         description: Texto generado y consumo de tokens reportado por DeepSeek.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RespuestaIA'
 *       '400':
 *         $ref: '#/components/responses/SolicitudInvalida'
 *       '429':
 *         $ref: '#/components/responses/IAError'
 *       '502':
 *         $ref: '#/components/responses/IAError'
 *       '503':
 *         $ref: '#/components/responses/IAError'
 *       '500':
 *         $ref: '#/components/responses/ErrorInterno'
 */
router.post('/preguntar', validar(preguntaSchema), limitarIA, async (req, res) => {
  res.status(200).json(await deepseek.preguntar(req.body.pregunta));
});

router.post('/preguntar/stream', validar(preguntaSchema), limitarIA, (req, res, next) =>
  enviarStream(req, res, next, (signal) => deepseek.transmitir(req.body.pregunta, undefined, [], signal)));

router.get('/uso', async (req, res) => res.json(await uso.diario(req.sesion)));
router.use('/conversaciones', require('./conversaciones.routes'));

module.exports = router;
