const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { after } = require('node:test');

// Cada proceso de pruebas tiene una base propia. Nunca se carga la clave real.
const directorio = path.resolve(__dirname, '../.test-data');
fs.mkdirSync(directorio, { recursive: true });
const archivo = path.join(directorio, `${process.pid}.db`);
fs.closeSync(fs.openSync(archivo, 'a'));
process.env.DATABASE_URL = `file:${archivo}`;
process.env.DEEPSEEK_API_KEY = '';
process.env.IA_RATE_LIMIT_MAX = '1000';
execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'db', 'execute',
  '--file', path.resolve(__dirname, '../prisma/migrations/202611110001_init/migration.sql'),
  '--url', process.env.DATABASE_URL], { stdio: 'pipe', env: process.env });

after(async () => {
  await require('../src/config/database').$disconnect();
  for (const sufijo of ['', '-journal', '-wal', '-shm']) fs.rmSync(archivo + sufijo, { force: true });
});
