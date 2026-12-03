const { AppError } = require('../utils/errors');
const prisma = require('../config/database');

async function listar() {
  return prisma.nota.findMany({ orderBy: { id: 'asc' } });
}

async function buscar(id) {
  if (id > 2147483647) throw new AppError(404, 'Nota no encontrada');
  const nota = await prisma.nota.findUnique({ where: { id } });

  if (!nota) {
    throw new AppError(404, 'Nota no encontrada');
  }

  return nota;
}

async function crear({ titulo, contenido }) {
  return prisma.nota.create({ data: { titulo, contenido } });
}

async function eliminar(id) {
  if (id > 2147483647) throw new AppError(404, 'Nota no encontrada');
  const resultado = await prisma.nota.deleteMany({ where: { id } });
  if (!resultado.count) throw new AppError(404, 'Nota no encontrada');
}

module.exports = { listar, buscar, crear, eliminar };
