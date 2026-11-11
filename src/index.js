require('dotenv').config({ quiet: true });

const app = require('./app');
const port = process.env.PORT || 3000;

app.listen(port, (error) => {
  if (error) {
    console.error(`No se pudo iniciar el servidor (${error.code || 'ERROR'}).`);
    process.exitCode = 1;
    return;
  }

  console.log(`Servidor iniciado en http://localhost:${port}`);
  console.log(`Swagger UI: http://localhost:${port}/api-docs`);
});
