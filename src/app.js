const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./config/swagger');
const notasRouter = require('./routes/notas.routes');
const iaRouter = require('./routes/ia.routes');
const errorHandler = require('./middlewares/errorHandler');
const { AppError } = require('./utils/errors');

const app = express();

app.disable('x-powered-by');
app.use(express.json());
app.use('/api', require('./middlewares/sesion'));

app.use('/api/notas', notasRouter);
app.use('/api/ia', iaRouter);
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

const frontend = path.resolve(__dirname, '../../lab5-web/dist');
if (fs.existsSync(path.join(frontend, 'index.html'))) {
  app.use(express.static(frontend));
  app.get('/{*ruta}', (req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/') || req.path.startsWith('/api-docs')
      || req.path.split('/').some((parte) => parte.startsWith('.'))) return next();
    res.sendFile(path.join(frontend, 'index.html'));
  });
}

app.use((req, res, next) => {
  next(new AppError(404, 'Ruta no encontrada.'));
});

app.use(errorHandler);

module.exports = app;
