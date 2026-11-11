const express = require('express');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./config/swagger');
const notasRouter = require('./routes/notas.routes');
const iaRouter = require('./routes/ia.routes');
const errorHandler = require('./middlewares/errorHandler');
const { AppError } = require('./utils/errors');

const app = express();

app.disable('x-powered-by');
app.use(express.json());

app.use('/api/notas', notasRouter);
app.use('/api/ia', iaRouter);
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.use((req, res, next) => {
  next(new AppError(404, 'Ruta no encontrada.'));
});

app.use(errorHandler);

module.exports = app;
