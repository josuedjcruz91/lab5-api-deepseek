require('dotenv').config({ quiet: true });
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
process.env.DATABASE_URL ||= 'file:./dev.db';
if (process.env.DATABASE_URL.startsWith('file:')) {
  const archivo = path.resolve(__dirname, '../prisma', process.env.DATABASE_URL.slice(5).split('?')[0]);
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  fs.closeSync(fs.openSync(archivo, 'a'));
}
execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], {
  stdio: 'inherit', env: process.env,
});
