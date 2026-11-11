const { Router } = require('express');
const { z } = require('zod');
const notas = require('../services/notas.service');
const validar = require('../middlewares/validar');
const { AppError } = require('../utils/errors');

const router = Router();

const notaSchema = z.object({
  titulo: z.string({ error: 'El título debe ser un string.' })
    .trim()
    .min(1, 'El título es obligatorio.')
    .max(100, 'El título debe tener como máximo 100 caracteres.'),
  contenido: z.string({ error: 'El contenido debe ser un string.' })
    .trim()
    .min(1, 'El contenido es obligatorio.')
    .max(5000, 'El contenido debe tener como máximo 5000 caracteres.'),
}).strict();

function validarId(req, res, next) {
  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return next(new AppError(400, 'El ID debe ser un entero positivo seguro.'));
  }

  req.params.id = id;
  return next();
}

/**
 * @openapi
 * tags:
 *   - name: Notas
 *     description: Notas almacenadas temporalmente en memoria.
 * components:
 *   schemas:
 *     Nota:
 *       type: object
 *       additionalProperties: false
 *       required: [id, titulo, contenido]
 *       properties:
 *         id:
 *           type: integer
 *           minimum: 1
 *           maximum: 9007199254740991
 *           readOnly: true
 *         titulo:
 *           type: string
 *           minLength: 1
 *           maxLength: 100
 *         contenido:
 *           type: string
 *           minLength: 1
 *           maxLength: 5000
 *       example:
 *         id: 1
 *         titulo: Introducción a REST
 *         contenido: REST es un estilo de arquitectura.
 *     CrearNota:
 *       type: object
 *       additionalProperties: false
 *       required: [titulo, contenido]
 *       description: Los textos se recortan antes de validarse. El ID lo genera el servidor.
 *       properties:
 *         titulo:
 *           type: string
 *           minLength: 1
 *           maxLength: 100
 *         contenido:
 *           type: string
 *           minLength: 1
 *           maxLength: 5000
 *       example:
 *         titulo: Aprendiendo Express
 *         contenido: Express permite construir APIs REST.
 *     Error:
 *       type: object
 *       additionalProperties: false
 *       required: [error]
 *       properties:
 *         error:
 *           type: string
 *         detalles:
 *           type: array
 *           description: Campos inválidos, cuando corresponde a validación del body.
 *           items:
 *             type: object
 *             required: [campo, mensaje]
 *             properties:
 *               campo:
 *                 type: string
 *               mensaje:
 *                 type: string
 *       example:
 *         error: Nota no encontrada
 *   parameters:
 *     NotaId:
 *       name: id
 *       in: path
 *       required: true
 *       description: Identificador numérico entero positivo seguro.
 *       schema:
 *         type: integer
 *         minimum: 1
 *         maximum: 9007199254740991
 *       example: 1
 *   responses:
 *     SolicitudInvalida:
 *       description: ID, JSON o campos inválidos; no se modifica el almacenamiento.
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Error'
 *           examples:
 *             campos:
 *               value:
 *                 error: Datos de entrada inválidos.
 *                 detalles:
 *                   - campo: titulo
 *                     mensaje: El título es obligatorio.
 *             id:
 *               value:
 *                 error: El ID debe ser un entero positivo seguro.
 *     NotaNoEncontrada:
 *       description: No existe una nota con ese identificador.
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Error'
 *           example:
 *             error: Nota no encontrada
 *     ErrorInterno:
 *       description: Error inesperado sin detalles internos del servidor.
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Error'
 *           example:
 *             error: Error interno
 */

/**
 * @openapi
 * /api/notas:
 *   get:
 *     tags: [Notas]
 *     summary: Listar todas las notas
 *     responses:
 *       '200':
 *         description: Lista de notas; un arreglo vacío si no hay ninguna.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Nota'
 *             examples:
 *               vacio:
 *                 value: []
 *               conNotas:
 *                 value:
 *                   - id: 1
 *                     titulo: Introducción a REST
 *                     contenido: REST es un estilo de arquitectura.
 *       '500':
 *         $ref: '#/components/responses/ErrorInterno'
 */
router.get('/', (req, res) => {
  res.status(200).json(notas.listar());
});

/**
 * @openapi
 * /api/notas/{id}:
 *   get:
 *     tags: [Notas]
 *     summary: Consultar una nota por ID
 *     parameters:
 *       - $ref: '#/components/parameters/NotaId'
 *     responses:
 *       '200':
 *         description: Nota encontrada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Nota'
 *       '400':
 *         $ref: '#/components/responses/SolicitudInvalida'
 *       '404':
 *         $ref: '#/components/responses/NotaNoEncontrada'
 *       '500':
 *         $ref: '#/components/responses/ErrorInterno'
 */
router.get('/:id', validarId, (req, res) => {
  res.status(200).json(notas.buscar(req.params.id));
});

/**
 * @openapi
 * /api/notas:
 *   post:
 *     tags: [Notas]
 *     summary: Crear una nota con ID automático
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CrearNota'
 *     responses:
 *       '201':
 *         description: Nota creada.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Nota'
 *       '400':
 *         $ref: '#/components/responses/SolicitudInvalida'
 *       '500':
 *         $ref: '#/components/responses/ErrorInterno'
 */
router.post('/', validar(notaSchema), (req, res) => {
  res.status(201).json(notas.crear(req.body));
});

/**
 * @openapi
 * /api/notas/{id}:
 *   delete:
 *     tags: [Notas]
 *     summary: Eliminar una nota por ID
 *     parameters:
 *       - $ref: '#/components/parameters/NotaId'
 *     responses:
 *       '204':
 *         description: Nota eliminada; respuesta sin body.
 *       '400':
 *         $ref: '#/components/responses/SolicitudInvalida'
 *       '404':
 *         $ref: '#/components/responses/NotaNoEncontrada'
 *       '500':
 *         $ref: '#/components/responses/ErrorInterno'
 */
router.delete('/:id', validarId, (req, res) => {
  notas.eliminar(req.params.id);
  res.status(204).end();
});

module.exports = router;
