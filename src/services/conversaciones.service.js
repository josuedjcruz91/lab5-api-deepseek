const prisma = require('../config/database');
const deepseek = require('./deepseek.service');
const { AppError } = require('../utils/errors');
const ocupadas = new Set();

const seleccionar = { id: true, titulo: true, creada: true, actualizada: true };

async function listar(sesion) {
  return prisma.conversacion.findMany({ where: { sesion }, select: seleccionar,
    orderBy: { actualizada: 'desc' }, take: 50 });
}

async function crear(sesion) {
  return prisma.conversacion.create({ data: { sesion }, select: seleccionar });
}

async function buscar(id, sesion) {
  const conversacion = await prisma.conversacion.findFirst({ where: { id, sesion },
    select: { ...seleccionar, mensajes: { orderBy: { id: 'asc' },
      select: { id: true, role: true, content: true } } } });
  if (!conversacion) throw new AppError(404, 'Conversación no encontrada');
  return conversacion;
}

async function eliminar(id, sesion) {
  await buscar(id, sesion);
  if (ocupadas.has(id)) throw new AppError(409, 'CONVERSACION_OCUPADA');
  ocupadas.add(id);
  try {
    const { count } = await prisma.conversacion.deleteMany({ where: { id, sesion } });
    if (!count) throw new AppError(404, 'Conversación no encontrada');
  } finally {
    ocupadas.delete(id);
  }
}

async function* conversar(id, sesion, pregunta, signal) {
  if (ocupadas.has(id)) throw new AppError(409, 'CONVERSACION_OCUPADA');
  ocupadas.add(id);
  try {
    const conversacion = await buscar(id, sesion);
    // Mantener turnos completos y limitar el contexto enviado al proveedor.
    const historial = [];
    let caracteres = 0;
    for (let i = conversacion.mensajes.length - 2; i >= 0 && historial.length < 20; i -= 2) {
      const par = conversacion.mensajes.slice(i, i + 2);
      const longitud = par.reduce((n, m) => n + m.content.length, 0);
      if (caracteres + longitud > 24000) break;
      historial.unshift(...par.map(({ role, content }) => ({ role, content })));
      caracteres += longitud;
    }
    for await (const evento of deepseek.transmitir(pregunta, undefined, historial, signal)) {
      if (evento.tipo === 'fin') {
        if (signal?.aborted) return;
        await prisma.conversacion.update({ where: { id }, data: {
          titulo: conversacion.mensajes.length ? conversacion.titulo : pregunta.slice(0, 60),
          mensajes: { create: [
            { role: 'user', content: pregunta }, { role: 'assistant', content: evento.respuesta },
          ] },
        } });
      }
      yield evento;
    }
  } finally {
    ocupadas.delete(id);
  }
}

module.exports = { listar, crear, buscar, eliminar, conversar };
