/**
 * @openapi
 * components:
 *   schemas:
 *     Conversacion:
 *       type: object
 *       properties:
 *         id: { type: string, format: uuid }
 *         titulo: { type: string }
 *         creada: { type: string, format: date-time }
 *         actualizada: { type: string, format: date-time }
 *         mensajes:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id: { type: integer }
 *               role: { type: string, enum: [user, assistant] }
 *               content: { type: string }
 *     UsoDiario:
 *       type: object
 *       description: Día de Costa Rica, tarifas de referencia configurables; no es una factura. Los intentos sin métricas no se incluyen en el costo.
 *       properties:
 *         dia: { type: string, format: date }
 *         zonaHoraria: { type: string, example: America/Costa_Rica }
 *         moneda: { type: string, example: USD }
 *         entrada: { type: integer }
 *         salida: { type: integer }
 *         costoEstimadoUSD: { type: number }
 *         solicitudes: { type: integer }
 *         sinMetricas: { type: integer }
 *         referencia: { type: boolean }
 *         tarifas: { type: object }
 *         peticiones: { type: array, items: { type: object } }
 *   parameters:
 *     ConversacionId:
 *       name: id
 *       in: path
 *       required: true
 *       schema: { type: string, format: uuid }
 *   responses:
 *     StreamIA:
 *       description: Eventos SSE delta, fin o error. Un error posterior al comienzo del stream se envía como evento error con estado lógico. Al desconectarse el navegador se cancela la generación. Puede consumir créditos.
 *       content:
 *         text/event-stream:
 *           schema: { type: string }
 *           example: "event: delta\ndata: {\"tipo\":\"delta\",\"texto\":\"Hola\"}\n\nevent: fin\ndata: {\"tipo\":\"fin\",\"respuesta\":\"Hola\",\"uso\":{\"input_tokens\":12,\"output_tokens\":1}}\n\n"
 *     ErrorConversacion:
 *       description: Conversación inválida, inexistente, ajena a la sesión o ya ocupada según el código HTTP.
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Error' }
 *     LimiteIA:
 *       description: Se alcanzó el límite compartido de IA, por defecto 20 solicitudes por IP en 15 minutos. Incluye Retry-After. No se contacta al proveedor.
 *       content:
 *         application/json:
 *           example: { error: LIMITE_IA_ALCANZADO }
 * /api/ia/preguntar/stream:
 *   post:
 *     tags: [IA]
 *     summary: Preguntar con streaming sin historial
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Pregunta' }
 *     responses:
 *       '200': { $ref: '#/components/responses/StreamIA' }
 *       '400': { $ref: '#/components/responses/SolicitudInvalida' }
 *       '429': { $ref: '#/components/responses/LimiteIA' }
 *       '502': { $ref: '#/components/responses/IAError' }
 *       '503': { $ref: '#/components/responses/IAError' }
 * /api/ia/uso:
 *   get:
 *     tags: [IA]
 *     summary: Consumo y estimación diaria de la sesión actual
 *     responses:
 *       '200':
 *         description: Totales persistidos y hasta 50 solicitudes recientes del día.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/UsoDiario' }
 * /api/ia/conversaciones:
 *   get:
 *     tags: [IA]
 *     summary: Listar hasta 50 conversaciones recientes de la sesión
 *     responses:
 *       '200':
 *         description: Historial propio, identificado por cookie HttpOnly del navegador.
 *         content:
 *           application/json:
 *             schema: { type: array, items: { $ref: '#/components/schemas/Conversacion' } }
 *   post:
 *     tags: [IA]
 *     summary: Crear una conversación vacía sin llamar al proveedor
 *     responses:
 *       '201':
 *         description: Conversación creada.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Conversacion' }
 *       '400': { $ref: '#/components/responses/SolicitudInvalida' }
 * /api/ia/conversaciones/{id}:
 *   get:
 *     tags: [IA]
 *     summary: Consultar una conversación propia y sus mensajes
 *     parameters: [{ $ref: '#/components/parameters/ConversacionId' }]
 *     responses:
 *       '200':
 *         description: Historial completo guardado.
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Conversacion' }
 *       '400': { $ref: '#/components/responses/ErrorConversacion' }
 *       '404': { $ref: '#/components/responses/ErrorConversacion' }
 *   delete:
 *     tags: [IA]
 *     summary: Eliminar una conversación propia y sus mensajes
 *     parameters: [{ $ref: '#/components/parameters/ConversacionId' }]
 *     responses:
 *       '204': { description: Eliminada sin body. }
 *       '400': { $ref: '#/components/responses/ErrorConversacion' }
 *       '404': { $ref: '#/components/responses/ErrorConversacion' }
 *       '409': { $ref: '#/components/responses/ErrorConversacion' }
 * /api/ia/conversaciones/{id}/mensajes/stream:
 *   post:
 *     tags: [IA]
 *     summary: Conversar en varios turnos con streaming y contexto persistido
 *     description: Envía como máximo los últimos 10 turnos completos y 24000 caracteres de historial. Los turnos incompletos no se guardan. Comparte el límite de uso con preguntas y resúmenes.
 *     parameters: [{ $ref: '#/components/parameters/ConversacionId' }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Pregunta' }
 *     responses:
 *       '200': { $ref: '#/components/responses/StreamIA' }
 *       '400': { $ref: '#/components/responses/SolicitudInvalida' }
 *       '404': { $ref: '#/components/responses/ErrorConversacion' }
 *       '409': { $ref: '#/components/responses/ErrorConversacion' }
 *       '429': { $ref: '#/components/responses/LimiteIA' }
 *       '502': { $ref: '#/components/responses/IAError' }
 *       '503': { $ref: '#/components/responses/IAError' }
 */
